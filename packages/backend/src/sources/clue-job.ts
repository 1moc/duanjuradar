/**
 * Low-frequency candidate-clue job: public Baidu HTML plus isolated MSN Playwright render.
 * The browser only starts when CLUE_RENDERER=true (site-specific short-lived container).
 * Unverified items stay pending and reviewable. No captcha bypass, no unpublished APIs,
 * no attaching to a host/desktop Chrome, no full-text republication.
 */
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "../config.ts";
import { sql } from "../db.ts";
import { upsertMaterial } from "../content/materials.ts";
import { queueProcessing } from "../jobs/content.ts";
import { identityKeyForUrl } from "../lib/url.ts";
import { guardedFetch, requireOk } from "../lib/http-fetch.ts";
import {
  applyPublisherEvidence,
  assertLiveFetchAllowed,
  decidePromotion,
  extractPublisherEvidence,
  isPublisherDeepLink,
  loadClueDiscoveryConfig,
  looksLikeChallengePage,
  mergeAndDedup,
  normalizeArticleUrl,
  parseBaiduRealtimeHtml,
  parseMsnRenderImport,
  isHomepageOrHub,
  STALE_SKIP_MODEL_MS,
  type ClueDiscoveryConfig,
  type ClueRecord,
 } from "./clue-discovery.ts";
import {
  applyMsnArticlePublisher,
  extractPublisherCandidatesFromMsnArticle,
  findSameTitleDeepLink,
  isMsnArticleUrl,
  parseMsnRenderedTopic,
  pickPublisherDeepLink,
} from "./msn-render.ts";
import {
  CLUE_MAX_RETRY_ATTEMPTS,
  isOnCooldown,
  knownPublisherUrl,
  loadRotationState,
  publisherCooldownMs,
  recordMsnArticleVisit,
  recordPublisherVisit,
  rotationKey,
  saveRotationState,
  selectMsnArticlesToRender,
  type RotationState,
} from "./clue-rotation.ts";

export const VERIFIED_SOURCE_ID = "clue-baidu-verified";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function dataRoot(): string {
  return join(config.dataDir, "clue-discovery");
}

export function rotationStatePath(): string {
  return join(dataRoot(), "rotation-state.json");
}

function applyKnownPublisher(clue: ClueRecord, state: RotationState): ClueRecord {
  if (isPublisherDeepLink(clue.originalUrl ?? clue.canonicalUrl)) return clue;
  const pub = knownPublisherUrl(state, clue.aggregatorUrl ?? clue.originalUrl);
  if (!pub || !isPublisherDeepLink(pub)) return clue;
  return {
    ...clue,
    originalUrl: pub,
    canonicalUrl: clue.canonicalUrl && isPublisherDeepLink(clue.canonicalUrl) ? clue.canonicalUrl : pub,
    dedupKey: pub,
    status: "pending",
    statusReason: "publisher-deep-link-pending-verification",
    evidence: { ...clue.evidence, fromRotationState: pub },
  };
}

function stamp(now = new Date()): string {
  return now.toISOString().replace(/[:.]/g, "-");
}

export function writeRunLog(run: Record<string, unknown>, now = new Date()): string {
  const dir = join(dataRoot(), "runs");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${stamp(now)}.json`);
  writeFileSync(path, JSON.stringify(run, null, 2) + "\n");
  return path;
}

export function loadMsnImportSnapshots(): { file: string; snapshot: unknown }[] {
  const dir = join(dataRoot(), "msn-import");
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(dir, "processed"), { recursive: true });
  const out: { file: string; snapshot: unknown }[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const path = join(dir, name);
    try {
      out.push({ file: path, snapshot: JSON.parse(readFileSync(path, "utf8")) });
    } catch (error) {
      out.push({ file: path, snapshot: { error: String(error instanceof Error ? error.message : error) } });
    }
  }
  return out;
}

function archiveMsnImport(file: string): void {
  const dest = join(dataRoot(), "msn-import", "processed", `${stamp()}-${file.split("/").pop()}`);
  try { renameSync(file, dest); } catch { /* leave in place if archive fails */ }
}

export async function loadKnownDedupKeys(urls: string[]): Promise<Set<string>> {
  const normalized = [...new Set(urls.map((u) => normalizeArticleUrl(u) ?? u).filter(Boolean))];
  if (!normalized.length) return new Set();
  const identities = normalized.map((u) => identityKeyForUrl(u)).filter((k): k is string => !!k);
  const rows = await sql<{ url: string; identity_key: string }[]>`
    SELECT url, identity_key FROM articles
    WHERE url = ANY(${normalized}) OR identity_key = ANY(${identities})`;
  const keys = new Set<string>();
  for (const row of rows) {
    const n = normalizeArticleUrl(row.url);
    if (n) keys.add(n);
    keys.add(row.identity_key);
  }
  return keys;
}

function isChallengeOrEmpty(html: string): string | null {
  if (looksLikeChallengePage(html)) return "challenge-or-captcha-page-stop";
  if (!html || html.trim().length < 200) return "empty-or-truncated-html";
  if (!/data-sf-visited=|"titleurl"\s*:/i.test(html)) return "no-parseable-realtime-cards";
  return null;
}

async function fetchPublicHtml(url: string, timeoutMs: number): Promise<{ html: string; finalUrl: string }> {
  const res = requireOk(await guardedFetch(url, { timeoutMs, truncate: true }), "clue-discovery");
  return { html: res.text(), finalUrl: res.url };
}

export async function verifyPublisher(clue: ClueRecord, timeoutMs: number): Promise<ClueRecord> {
  const url = clue.originalUrl ?? clue.canonicalUrl;
  if (!url || !isPublisherDeepLink(url)) return clue;
  try {
    const { html } = await fetchPublicHtml(url, timeoutMs);
    return applyPublisherEvidence(clue, extractPublisherEvidence(html));
  } catch (error) {
    return {
      ...clue,
      status: "pending",
      statusReason: `publisher-fetch-failed:${error instanceof Error ? error.message : String(error)}`.slice(0, 300),
    };
  }
}

async function promoteVerified(clue: ClueRecord, sourceId: string): Promise<{ articleId: string; created: boolean; queued: boolean }> {
  const url = clue.canonicalUrl ?? clue.originalUrl;
  if (!url) throw new Error("missing publisher url");
  const res = await upsertMaterial({
    sourceId,
    url,
    title: clue.title,
    author: clue.sourceName,
    publishedAt: clue.publishedAt ? new Date(clue.publishedAt) : null,
    publicationTime: clue.publishedAt,
    excerpt: clue.summary ? clue.summary.slice(0, 240) : null,
    bodyStatus: "pending",
    via: "clue-discovery",
  });
  let queued = false;
  if (res.created || res.revised || res.processingNeeded) {
    queued = !!(await queueProcessing(res.articleId));
  }
  return { articleId: res.articleId, created: res.created, queued };
}

export interface ClueJobResult {
  skipped?: boolean;
  reason?: string;
  baidu?: Record<string, unknown>;
  msnLive?: Record<string, unknown>;
  msnImport?: Record<string, unknown>;
  logPath: string;
}

export async function runClueDiscoveryJob(opts: { config?: ClueDiscoveryConfig; now?: Date } = {}): Promise<ClueJobResult> {
  const cfg = opts.config ?? loadClueDiscoveryConfig();
  const now = opts.now ?? new Date();
  if (process.env.CLUE_RENDERER !== "true") {
    const logPath = writeRunLog({
      startedAt: now.toISOString(),
      skipped: true,
      reason: "live-job-runs-in-isolated-renderer-container",
    }, now);
    return { skipped: true, reason: "live-job-runs-in-isolated-renderer-container", logPath };
  }
  const sourceId = cfg.verifiedSourceId ?? VERIFIED_SOURCE_ID;
  const run: Record<string, unknown> = {
    startedAt: now.toISOString(),
    renderer: true,
    flags: {
      enabled: cfg.enabled,
      baiduLiveFetch: cfg.baiduLiveFetch,
      msnLiveFetch: cfg.msnLiveFetch,
      msnImportEnabled: cfg.msnImportEnabled,
      promoteToModel: cfg.promoteToModel,
    },
    robotsFact: {
      baiduSearchPathAllowedByRobots: cfg.robotsAndTerms.baiduSearchPathAllowedByRobots,
      baiduLiveFetchLicense: cfg.robotsAndTerms.baiduLiveFetchLicense,
    },
  };

  const baidu = await runBaidu(cfg, sourceId, now);
  const msnLive = await runMsnLive(cfg, sourceId, now);
  const msnImport = await runMsnImport(cfg, sourceId, now);
  run.baidu = baidu;
  run.msnLive = msnLive;
  run.msnImport = msnImport;
  run.finishedAt = new Date().toISOString();
  const logPath = writeRunLog(run, now);
  return { baidu, msnLive, msnImport, logPath };
}

async function lookupSameTitle(title: string, homepage: string, timeoutMs: number): Promise<string | null> {
  let origin: string;
  try { origin = new URL(homepage).origin; } catch { return null; }
  const search = `${origin}/search?q=${encodeURIComponent(title)}`;
  try {
    const res = await guardedFetch(search, { timeoutMs, truncate: true });
    if (res.status !== 200) return null;
    if (looksLikeChallengePage(res.text())) return null;
    return findSameTitleDeepLink(res.text(), res.url, title, origin);
  } catch {
    return null;
  }
}

async function runMsnLive(cfg: ClueDiscoveryConfig, sourceId: string, now: Date): Promise<Record<string, unknown>> {
  try {
    assertLiveFetchAllowed("msn", cfg);
  } catch (error) {
    return { skipped: true, reason: error instanceof Error ? error.message : String(error) };
  }
  let renderPublicPages: typeof import("./msn-runtime.ts").renderPublicPages;
  try {
    ({ renderPublicPages } = await import("./msn-runtime.ts"));
  } catch (error) {
    return { ok: false, error: `playwright-unavailable:${error instanceof Error ? error.message : String(error)}` };
  }
  const state = loadRotationState(rotationStatePath());
  const topicUrl = cfg.entryUrls.msnTopic;
  let rendered;
  try {
    rendered = await renderPublicPages([topicUrl], { timeoutMs: cfg.requestTimeoutMs, intervalMs: cfg.minIntervalMs });
  } catch (error) {
    return { ok: false, renderSuccess: false, error: error instanceof Error ? error.message : String(error) };
  }
  const topic = rendered[0];
  if (!topic) return { ok: false, error: "topic-render-empty", renderSuccess: false };
  if (topic.challenged) {
    return {
      ok: false,
      renderSuccess: true,
      stopped: "captcha-or-access-control",
      error: topic.error ?? "challenge-or-captcha-page-stop",
      finalUrl: topic.finalUrl,
      htmlBytes: topic.html.length,
      title: topic.title,
    };
  }
  if (topic.error && !topic.html) {
    return { ok: false, renderSuccess: false, error: topic.error, finalUrl: topic.finalUrl };
  }
  const dumpDir = join("/data", "clue-discovery", "runs");
  try { mkdirSync(dumpDir, { recursive: true }); } catch { /* ignore */ }
  const dumpName = `msn-topic-${now.toISOString().replace(/[:.]/g, "-")}.html`;
  const dumpPath = join(dumpDir, dumpName);
  try { writeFileSync(dumpPath, topic.html, "utf8"); } catch { /* ignore */ }
  const arHrefCount = (topic.html.match(/\/ar-[A-Za-z0-9]+/gi) || []).length;
  const h1Match = topic.html.match(/<h1[^>]*>([\s\S]{0,200}?)<\/h1>/i);
  const parsed = mergeAndDedup(parseMsnRenderedTopic(topic.html, topic.finalUrl)).map((c) => applyKnownPublisher(c, state));
  const needPool = parsed
    .filter((c) => c.status === "pending" && !isPublisherDeepLink(c.originalUrl) && isMsnArticleUrl(c.aggregatorUrl ?? c.originalUrl))
    .map((c) => ({ title: c.title, url: (c.aggregatorUrl ?? c.originalUrl)! }));
  const rotated = selectMsnArticlesToRender(needPool, state, now, cfg.maxItemsPerRun);
  const articleUrls = rotated.selected.map((item) => item.url);
  const articlePages = articleUrls.length
    ? await renderPublicPages(articleUrls, { timeoutMs: cfg.requestTimeoutMs, intervalMs: cfg.minIntervalMs })
    : [];
  const byUrl = new Map<string, (typeof articlePages)[number]>();
  for (const page of articlePages) {
    for (const key of [page.requestedUrl, page.finalUrl, rotationKey(page.requestedUrl), rotationKey(page.finalUrl)]) {
      if (key) byUrl.set(key, page);
    }
  }
  const resolved: ClueRecord[] = [];
  for (const clue of parsed) {
    const articleUrl = clue.aggregatorUrl ?? clue.originalUrl;
    const page = articleUrl ? (byUrl.get(articleUrl) ?? byUrl.get(rotationKey(articleUrl) ?? "")) : undefined;
    if (!page || !page.html || page.challenged) {
      if (page && articleUrl) {
        recordMsnArticleVisit(state, articleUrl, now, page.challenged ? "challenge-or-access-control" : (page.error || "empty-html"));
      }
      if (page?.challenged) {
        resolved.push({ ...clue, status: "pending", statusReason: "msn-article-challenge-or-access-control-stop" });
        break;
      }
      resolved.push(clue);
      continue;
    }
    let next = applyMsnArticlePublisher(clue, extractPublisherCandidatesFromMsnArticle(page.html, page.finalUrl));
    const home = next.evidence.homepageCandidate;
    if (next.statusReason === "publisher-homepage-only-no-article-deep-link" && home && next.title) {
      const found = await lookupSameTitle(next.title, home, cfg.requestTimeoutMs);
      if (found) {
        next = {
          ...next,
          originalUrl: found,
          canonicalUrl: found,
          dedupKey: found,
          status: "pending",
          statusReason: "publisher-deep-link-pending-verification",
          evidence: { ...next.evidence, sameTitleLookup: found },
        };
      }
    }
    resolved.push(next);
    const renderedKey = articleUrl ? rotationKey(articleUrl) ?? articleUrl : null;
    if (renderedKey && page) {
      const pub = isPublisherDeepLink(next.originalUrl) ? next.originalUrl : null;
      recordMsnArticleVisit(state, renderedKey, now, page.error ? `render-error:${page.error}` : (pub ? "publisher-deep-link-found" : (next.statusReason || "no-publisher-deep-link")), pub);
    }
  }
  const processed = await processClues(mergeAndDedup(resolved), cfg, sourceId, now, "msn-live-render", state);
  try { saveRotationState(rotationStatePath(), state, now); } catch { /* keep going; next run reloads last good state */ }
  return {
    ...processed,
    renderSuccess: true,
    topicTitle: topic.title,
    topicFinalUrl: topic.finalUrl,
    topicHtmlBytes: topic.html.length,
    topicArHrefCount: arHrefCount,
    topicH1: h1Match ? h1Match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : null,
    topicDumpPath: dumpPath,
    topicWaitNote: topic.error ?? null,
    articleRenders: articlePages.map((p) => ({ url: p.requestedUrl, finalUrl: p.finalUrl, challenged: p.challenged, error: p.error ?? null, htmlBytes: p.html.length })),
    rotationSelected: articleUrls,
    rotationSkipped: rotated.skipped,
  };
}

async function runBaidu(cfg: ClueDiscoveryConfig, sourceId: string, now: Date): Promise<Record<string, unknown>> {
  try {
    assertLiveFetchAllowed("baidu", cfg);
  } catch (error) {
    return { skipped: true, reason: error instanceof Error ? error.message : String(error) };
  }
  let html: string;
  let finalUrl: string;
  try {
    const got = await fetchPublicHtml(cfg.entryUrls.baiduRealtime, cfg.requestTimeoutMs);
    html = got.html;
    finalUrl = got.finalUrl;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  const challenge = isChallengeOrEmpty(html);
  if (challenge) return { ok: false, error: challenge, finalUrl, htmlBytes: html.length };
  const parsed = mergeAndDedup(parseBaiduRealtimeHtml(html, finalUrl));
  const state = loadRotationState(rotationStatePath());
  const result = await processClues(parsed, cfg, sourceId, now, "baidu-realtime-html", state);
  try { saveRotationState(rotationStatePath(), state, now); } catch { /* ignore */ }
  return result;
}

async function runMsnImport(cfg: ClueDiscoveryConfig, sourceId: string, now: Date): Promise<Record<string, unknown>> {
  if (!cfg.enabled || !cfg.msnImportEnabled) return { skipped: true, reason: "msn import disabled" };
  const files = loadMsnImportSnapshots();
  if (!files.length) return { ok: true, importedFiles: 0, note: "no structured snapshots in data/clue-discovery/msn-import; screenshots are not a feed" };
  const all: ClueRecord[] = [];
  const fileNotes: Array<Record<string, unknown>> = [];
  for (const file of files) {
    if (file.snapshot && typeof file.snapshot === "object" && "error" in (file.snapshot as object)) {
      fileNotes.push({ file: file.file, error: (file.snapshot as { error: string }).error });
      continue;
    }
    try {
      const clues = parseMsnRenderImport(file.snapshot as Parameters<typeof parseMsnRenderImport>[0]);
      all.push(...clues);
      fileNotes.push({ file: file.file, parsed: clues.length });
      archiveMsnImport(file.file);
    } catch (error) {
      fileNotes.push({ file: file.file, error: error instanceof Error ? error.message : String(error) });
    }
  }
  const processed = await processClues(mergeAndDedup(all), cfg, sourceId, now, "msn-render-import");
  return { ...processed, files: fileNotes };
}

async function processClues(
  clues: ClueRecord[],
  cfg: ClueDiscoveryConfig,
  sourceId: string,
  now: Date,
  origin: string,
  state?: RotationState,
): Promise<Record<string, unknown>> {
  const candidateUrls = clues.map((c) => c.dedupKey ?? c.originalUrl).filter((u): u is string => !!u);
  const known = await loadKnownDedupKeys(candidateUrls);
  const pending: Array<{ title: string; url: string | null; reason: string }> = [];
  const promoted: Array<Record<string, unknown>> = [];
  let verifiedFetches = 0;
  let first = true;
  let index = 0;
  for (; index < clues.length; index++) {
    const clue = clues[index]!;
    if (promoted.length >= cfg.maxItemsPerRun) break;
    const key = clue.dedupKey ?? clue.canonicalUrl ?? clue.originalUrl;
    if (key && known.has(key)) {
      pending.push({ title: clue.title, url: clue.originalUrl, reason: "duplicate-skip-model" });
      continue;
    }
    const publisherUrl = clue.originalUrl ?? clue.canonicalUrl;
    if (state && publisherUrl && isPublisherDeepLink(publisherUrl)) {
      const rec = state.publishers[rotationKey(publisherUrl) ?? publisherUrl];
      const gate = isOnCooldown(rec, now, publisherCooldownMs(rec?.lastResult), CLUE_MAX_RETRY_ATTEMPTS);
      if (gate.blocked) {
        pending.push({
          title: clue.title,
          url: publisherUrl,
          reason: gate.reason === "retry-exhausted" ? "publisher-retry-exhausted" : "publisher-verify-cooldown",
        });
        continue;
      }
    }
    if (!isPublisherDeepLink(clue.originalUrl ?? clue.canonicalUrl)) {
      const host = (() => { try { return new URL(clue.originalUrl ?? clue.canonicalUrl ?? "https://invalid.invalid").hostname; } catch { return ""; } })();
      const reason = host.endsWith("baijiahao.baidu.com")
        ? "baijiahao-not-independent-publisher-pending"
        : (clue.statusReason || "unconfirmed-publisher-deep-link");
      pending.push({ title: clue.title, url: clue.originalUrl, reason });
      continue;
    }
    if (!first) await sleep(cfg.minIntervalMs);
    first = false;
    verifiedFetches += 1;
    const verified = await verifyPublisher(clue, cfg.requestTimeoutMs);
    if (state && (verified.originalUrl ?? verified.canonicalUrl)) {
      recordPublisherVisit(state, (verified.originalUrl ?? verified.canonicalUrl)!, now, verified.statusReason || (verified.publishedAt ? "verified" : "pending"), clue.aggregatorUrl);
    }
    const decision = decidePromotion(verified, { config: cfg, knownDedupKeys: known, now, staleAfterMs: STALE_SKIP_MODEL_MS });
    if (!decision.canPromoteToModel) {
      pending.push({ title: verified.title, url: verified.originalUrl, reason: decision.reason });
      continue;
    }
    try {
      const result = await promoteVerified(verified, sourceId);
      promoted.push({
        title: verified.title,
        url: verified.canonicalUrl ?? verified.originalUrl,
        publishedAt: verified.publishedAt,
        sourceName: verified.sourceName,
        ...result,
      });
      if (verified.dedupKey) known.add(verified.dedupKey);
    } catch (error) {
      pending.push({ title: verified.title, url: verified.originalUrl, reason: `promote-failed:${error instanceof Error ? error.message : String(error)}`.slice(0, 300) });
    }
  }
  for (const clue of clues.slice(index)) {
    pending.push({ title: clue.title, url: clue.originalUrl, reason: "run-cap-pending-review" });
  }
  return {
    ok: true,
    origin,
    parsed: clues.length,
    publisherFetches: verifiedFetches,
    promoted: promoted.length,
    pendingReview: pending.length,
    itemsPromoted: promoted,
    itemsPending: pending,
  };
}
