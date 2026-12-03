/**
 * Candidate-clue discovery from Baidu realtime public HTML and imported MSN render snapshots.
 * Pure parsing, verification and promotion rules. Live fetch, storage and model calls live in clue-job.ts
 * and stay behind explicit flags. Unverified clues stay pending and are never queued for the model.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseLooseDate } from "./dates.ts";

export type ClueStatus = "pending" | "verified" | "rejected";
export type TimeReliability = "absolute" | "relative-only" | "unknown";
export type ClueOrigin = "baidu-realtime-html" | "msn-render-import" | "msn-live-render";

export interface ClueDiscoveryConfig {
  enabled: boolean;
  baiduLiveFetch: boolean;
  msnLiveFetch: boolean;
  msnImportEnabled: boolean;
  promoteToModel: boolean;
  intervalMinutes: number;
  maxItemsPerRun: number;
  requestTimeoutMs: number;
  minIntervalMs: number;
  robotsAndTerms: {
    baiduSearchPathAllowedByRobots: boolean;
    baiduLiveFetchLicense: string;
    msnTopicPathAllowedByRobotsForStar: boolean;
    msnLiveFetchLicense: string;
    capabilityVsLicense: string;
  };
  entryUrls: { baiduRealtime: string; msnTopic: string };
  verifiedSourceId?: string;
}

export interface ClueRecord {
  title: string;
  sourceName: string | null;
  listTimeRaw: string | null;
  publishedAt: string | null;
  timeReliability: TimeReliability;
  originalUrl: string | null;
  canonicalUrl: string | null;
  dedupKey: string | null;
  aggregatorUrl: string | null;
  discoveredFrom: ClueOrigin;
  status: ClueStatus;
  statusReason: string;
  summary: string | null;
  evidence: Record<string, string | null>;
}

export interface PromoteDecision {
  canPromoteToModel: boolean;
  reason: string;
}

const AGGREGATOR_HOSTS = new Set([
  "m.baidu.com", "www.baidu.com", "baidu.com",
  "www.msn.cn", "msn.cn", "www.msn.com", "msn.com",
  "www.bing.com", "bing.com",
]);

const RELATIVE_TIME = /^(?:刚刚|昨天|前天|今天(?:\s*\d{1,2}:\d{2})?|\d{1,3}\s*(?:秒|分钟|分|小时|天)前)$/;

export function loadClueDiscoveryConfig(path = defaultConfigPath()): ClueDiscoveryConfig {
  const raw = JSON.parse(readFileSync(path, "utf8")) as ClueDiscoveryConfig;
  return raw;
}

function defaultConfigPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, "../../../../industry/clue-discovery.json");
}

export function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

export function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

export function normalizeArticleUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = decodeEntities(raw.trim());
  if (!value) return null;
  if (value.startsWith("//")) value = `https:${value}`;
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  url.protocol = "https:";
  url.hash = "";
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  if (url.hostname === "msn.cn" || url.hostname.endsWith(".msn.cn")) {
    url.hostname = "msn.com";
  }
  if (url.hostname === "msn.com" || url.hostname.endsWith(".msn.com")) {
    url.pathname = url.pathname.replace(/(\/zh-cn)+/g, "/zh-cn");
  }
  // Tracking params on Baidu / search pages are not part of the publisher identity.
  for (const key of ["wfr", "for", "searchword", "wd", "from", "ocid", "nsq", "lid", "ms", "tn", "sa", "atn", "ref"]) {
    url.searchParams.delete(key);
  }
  if ((url.pathname === "/" || url.pathname === "") && url.search === "") {
    url.pathname = "/";
  } else if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.slice(0, -1);
  }
  return url.toString();
}


const NEVER_PUBLISHER_HOSTS = new Set([
  "microsoft.com",
  "go.microsoft.com",
  "privacy.microsoft.com",
  "about.ads.microsoft.com",
  "login.live.com",
  "live.com",
  "office.com",
  "xbox.com",
  "microsoftonline.com",
  "windows.com",
  "aka.ms",
  "azure.com",
]);

export function isPlatformOrVendorUrl(raw: string | null | undefined): boolean {
  try {
    const url = new URL(normalizeArticleUrl(raw) ?? raw ?? "https://invalid.invalid");
    const host = url.hostname.replace(/^www\./, "");
    return [...NEVER_PUBLISHER_HOSTS].some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export function isHomepageOrHub(raw: string | null | undefined): boolean {
  const normalized = normalizeArticleUrl(raw);
  if (!normalized) return true;
  const url = new URL(normalized);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return true;
  if (/^\/(zh-cn|en-us|en|zh)$/.test(path)) return true;
  if (/^\/(privacy|privacystatement|servicesagreement|legal|terms)(\/|$)/i.test(path)) return true;
  if (/^\/zh-cn\/(privacy|privacystatement|servicesagreement|legal|terms)(\/|$)/i.test(path)) return true;
  if (/^\/(news|entertainment|channel|topic|feed|sf)$/i.test(path)) return true;
  if (/^\/zh-cn\/(news|entertainment|channel|topic|feed)?$/i.test(path)) return true;
  if (url.hostname.endsWith("baidu.com") && !url.hostname.startsWith("baijiahao.") && (path.startsWith("/sf") || path === "/s" || path.startsWith("/s?"))) return true;
  return false;
}

export function isAggregatorHost(raw: string | null | undefined): boolean {
  try {
    const url = new URL(normalizeArticleUrl(raw) ?? raw ?? "https://invalid.invalid");
    const host = url.hostname.replace(/^www\./, "");
    return [...AGGREGATOR_HOSTS].some((h) => host === h || host.endsWith(`.${h.replace(/^www\./, "")}`))
      || host.endsWith("baidu.com") && !host.startsWith("baijiahao.");
  } catch {
    return true;
  }
}

export function isPublisherDeepLink(raw: string | null | undefined): boolean {
  const normalized = normalizeArticleUrl(raw);
  if (!normalized || isHomepageOrHub(normalized)) return false;
  if (isAggregatorHost(normalized) || isPlatformOrVendorUrl(normalized)) return false;
  // 百家号 has an article URL shape, but it is still a Baidu host and robots-disallowed for *.
  const host = new URL(normalized).hostname;
  if (host.endsWith("baijiahao.baidu.com")) return false;
  return true;
}

function firstMatch(html: string, pattern: RegExp): string | null {
  const m = html.match(pattern);
  return m?.[1] ? stripTags(m[1]) : null;
}

function cardField(chunk: string, classPrefix: string): string | null {
  const re = new RegExp(`class="[^"]*${classPrefix}[^"]*"[^>]*>([\\s\\S]*?)</(?:p|span|div|h1|h2|h3|a)>`, "i");
  return firstMatch(chunk, re);
}

export function parseBaiduRealtimeHtml(html: string, aggregatorUrl?: string): ClueRecord[] {
  const chunks: string[] = [];
  const re = /<a\b[^>]*data-sf-visited="[^"]+"[^>]*>[\s\S]*?<\/a>/gi;
  let m: RegExpExecArray | null;
  const found = html.match(re);
  if (found) chunks.push(...found);
  else {
    // Fall back to titleurl JSON fields if card markup is absent.
    for (const hit of html.matchAll(/"titleurl"\s*:\s*"((?:\\.|[^"\\])+)"/g)) {
      chunks.push(`data-sf-visited="${JSON.parse(`"${hit[1]}"`)}" <p class="title__x"></p>`);
    }
  }
  const out: ClueRecord[] = [];
  const seen = new Set<string>();
  for (const chunk of chunks) {
    const visited = firstMatch(chunk, /data-sf-visited="([^"]+)"/i)
      ?? firstMatch(chunk, /"titleurl"\s*:\s*"([^"]+)"/);
    const title = cardField(chunk, "title__") ?? firstMatch(chunk, /"title"\s*:\s*"([^"]+)"/);
    const sourceName = cardField(chunk, "text__") ?? cardField(chunk, "source__");
    const listTimeRaw = cardField(chunk, "time__");
    const summaryRaw = cardField(chunk, "abstract__");
    const summary = summaryRaw ? summaryRaw.slice(0, 180) : null;
    const originalUrl = normalizeArticleUrl(visited);
    const tc = firstMatch(chunk, /href="(https?:\/\/m\.baidu\.com\/[^"]+\/tc\?[^"]+)"/i);
    const dedupKey = originalUrl;
    if (dedupKey && seen.has(dedupKey)) continue;
    if (dedupKey) seen.add(dedupKey);
    const homepage = isHomepageOrHub(originalUrl);
    const publisher = isPublisherDeepLink(originalUrl);
    let status: ClueStatus = "pending";
    let statusReason = "awaiting publisher source and reliable timestamp";
    if (!title) { status = "rejected"; statusReason = "missing-title"; }
    else if (!originalUrl) { status = "pending"; statusReason = "no-original-url"; }
    else if (homepage) { status = "rejected"; statusReason = "homepage-or-hub-not-article"; }
    else if (!publisher) { status = "pending"; statusReason = originalUrl.includes("baijiahao.baidu.com") ? "baijiahao-unverified-robots-restricted" : "unconfirmed-publisher-deep-link"; }
    out.push({
      title: title ?? "",
      sourceName,
      listTimeRaw,
      publishedAt: null,
      timeReliability: listTimeRaw && RELATIVE_TIME.test(listTimeRaw.replace(/\s+/g, "")) ? "relative-only" : listTimeRaw ? "unknown" : "unknown",
      originalUrl,
      canonicalUrl: null,
      dedupKey,
      aggregatorUrl: tc ?? aggregatorUrl ?? null,
      discoveredFrom: "baidu-realtime-html",
      status,
      statusReason,
      summary,
      evidence: {
        listTimeRaw,
        dataSfVisited: visited,
        usedRelativeTimeAsAbsolute: "false",
      },
    });
  }
  return out;
}

export interface MsnImportItem {
  title?: string;
  sourceName?: string;
  publishedAt?: string;
  url?: string;
  publisherUrl?: string;
  summary?: string;
}

export interface MsnImportSnapshot {
  topicUrl?: string;
  fetchedAt?: string;
  items?: MsnImportItem[];
}

export function parseMsnRenderImport(snapshot: MsnImportSnapshot): ClueRecord[] {
  const out: ClueRecord[] = [];
  const seen = new Set<string>();
  for (const item of snapshot.items ?? []) {
    const title = (item.title ?? "").replace(/\s+/g, " ").trim();
    const publisher = normalizeArticleUrl(item.publisherUrl);
    const listed = normalizeArticleUrl(item.url);
    const originalUrl = publisher ?? listed;
    const dedupKey = originalUrl;
    if (dedupKey && seen.has(dedupKey)) continue;
    if (dedupKey) seen.add(dedupKey);
    const absolute = parseLooseDate(item.publishedAt ?? null, "+00:00");
    const hasDeepLink = isPublisherDeepLink(publisher);
    let status: ClueStatus = "pending";
    let statusReason = "awaiting publisher verification";
    if (!title) { status = "rejected"; statusReason = "missing-title"; }
    else if (isHomepageOrHub(originalUrl)) { status = "rejected"; statusReason = "homepage-or-hub-not-article"; }
    else if (!hasDeepLink) { status = "pending"; statusReason = "unconfirmed-publisher-deep-link"; }
    else { status = "pending"; statusReason = "publisher-deep-link-pending-verification"; }
    out.push({
      title,
      sourceName: item.sourceName ?? null,
      listTimeRaw: item.publishedAt ?? null,
      publishedAt: absolute && item.publishedAt && !RELATIVE_TIME.test(item.publishedAt) ? absolute.toISOString() : null,
      timeReliability: absolute && item.publishedAt && !RELATIVE_TIME.test(item.publishedAt) ? "absolute" : item.publishedAt ? "unknown" : "unknown",
      originalUrl,
      canonicalUrl: null,
      dedupKey,
      aggregatorUrl: listed && isAggregatorHost(listed) ? listed : snapshot.topicUrl ?? null,
      discoveredFrom: "msn-render-import",
      status,
      statusReason,
      summary: item.summary ? item.summary.slice(0, 180) : null,
      evidence: {
        importedPublisherUrl: item.publisherUrl ?? null,
        importedUrl: item.url ?? null,
        usedRelativeTimeAsAbsolute: "false",
      },
    });
  }
  return out;
}

export interface PublisherEvidence {
  title: string | null;
  canonicalUrl: string | null;
  publishedAt: string | null;
  timeReliability: TimeReliability;
  timeRaw: string | null;
}

export function extractPublisherEvidence(html: string): PublisherEvidence {
  const title = firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i)
    ?? firstMatch(html, /property=["']og:title["'][^>]*content=["']([^"']+)["']/i)
    ?? firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const canonical = firstMatch(html, /rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)
    ?? firstMatch(html, /property=["']og:url["'][^>]*content=["']([^"']+)["']/i);
  const absRaw = firstMatch(html, /property=["']article:published_time["'][^>]*content=["']([^"']+)["']/i)
    ?? firstMatch(html, /name=["']PubDate["'][^>]*content=["']([^"']+)["']/i)
    ?? firstMatch(html, /datetime=["']([^"']+)["']/i);
  const relative = firstMatch(html, />(\d{1,3}\s*(?:秒|分钟|分|小时|天)前)</);
  if (absRaw) {
    const parsed = parseLooseDate(absRaw, absRaw.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(absRaw) ? "+00:00" : "+08:00");
    if (parsed) {
      return {
        title,
        canonicalUrl: normalizeArticleUrl(canonical),
        publishedAt: parsed.toISOString(),
        timeReliability: "absolute",
        timeRaw: absRaw,
      };
    }
  }
  return {
    title,
    canonicalUrl: normalizeArticleUrl(canonical),
    publishedAt: null,
    timeReliability: relative ? "relative-only" : "unknown",
    timeRaw: relative ?? absRaw,
  };
}

export function applyPublisherEvidence(clue: ClueRecord, evidence: PublisherEvidence): ClueRecord {
  const canonicalUrl = evidence.canonicalUrl ?? clue.canonicalUrl;
  const originalUrl = canonicalUrl ?? clue.originalUrl;
  const next: ClueRecord = {
    ...clue,
    title: clue.title || evidence.title || clue.title,
    canonicalUrl,
    originalUrl,
    dedupKey: normalizeArticleUrl(canonicalUrl ?? originalUrl),
    publishedAt: evidence.timeReliability === "absolute" ? evidence.publishedAt : null,
    timeReliability: evidence.timeReliability,
    evidence: {
      ...clue.evidence,
      publisherTimeRaw: evidence.timeRaw,
      publisherCanonical: evidence.canonicalUrl,
      usedRelativeTimeAsAbsolute: "false",
    },
  };
  if (!isPublisherDeepLink(next.originalUrl) && !isPublisherDeepLink(next.canonicalUrl)) {
    next.status = next.status === "rejected" ? "rejected" : "pending";
    next.statusReason = next.statusReason === "homepage-or-hub-not-article" ? next.statusReason : "unconfirmed-publisher-deep-link";
    return next;
  }
  if (evidence.timeReliability === "absolute" && next.sourceName) {
    next.status = "verified";
    next.statusReason = "publisher-source-and-absolute-time-confirmed";
    return next;
  }
  next.status = "pending";
  next.statusReason = evidence.timeReliability === "relative-only"
    ? "publisher-time-only-relative-not-used-as-absolute"
    : "publisher-time-unreliable-or-missing";
  return next;
}

export const STALE_SKIP_MODEL_MS = 48 * 3600 * 1000;

export function decidePromotion(clue: ClueRecord, opts: {
  config: ClueDiscoveryConfig;
  knownDedupKeys?: Iterable<string>;
  now?: Date;
  staleAfterMs?: number;
}): PromoteDecision {
  const known = new Set([...opts.knownDedupKeys ?? []].map((k) => normalizeArticleUrl(k) ?? k));
  if (!opts.config.promoteToModel) return { canPromoteToModel: false, reason: "promoteToModel-flag-off" };
  if (clue.status !== "verified") return { canPromoteToModel: false, reason: `status-${clue.status}:${clue.statusReason}` };
  if (clue.timeReliability !== "absolute" || !clue.publishedAt) {
    return { canPromoteToModel: false, reason: "no-reliable-absolute-publishedAt" };
  }
  if (!clue.sourceName) return { canPromoteToModel: false, reason: "source-unconfirmed" };
  const key = clue.dedupKey ?? clue.canonicalUrl ?? clue.originalUrl;
  if (!key || !isPublisherDeepLink(key)) return { canPromoteToModel: false, reason: "no-publisher-deep-link" };
  if (known.has(key)) return { canPromoteToModel: false, reason: "duplicate-skip-model" };
  const staleAfter = opts.staleAfterMs ?? STALE_SKIP_MODEL_MS;
  const now = opts.now ?? new Date();
  const published = Date.parse(clue.publishedAt);
  if (Number.isFinite(published) && now.getTime() - published > staleAfter) {
    return { canPromoteToModel: false, reason: "stale-skip-model" };
  }
  return { canPromoteToModel: true, reason: "verified-unique-source-and-time" };
}

export function looksLikeChallengePage(html: string): boolean {
  const sample = html.slice(0, 20_000);
  if (/wappass\.baidu\.com|recaptcha|id="captcha"|class="[^"]*captcha/i.test(sample)) return true;
  if (/请完成验证|安全验证|滑动验证|verify\.baidu\.com/i.test(sample)) return true;
  return false;
}

export function assertLiveFetchAllowed(kind: "baidu" | "msn", config: ClueDiscoveryConfig): void {
  if (!config.enabled) throw new Error("clue-discovery disabled (enabled=false)");
  if (kind === "baidu") {
    if (!config.baiduLiveFetch) throw new Error("baidu live fetch is off");
    // robots.txt is a recorded legal/policy fact, not a technical access-control switch.
    // After the operator turns baiduLiveFetch on following risk disclosure, public HTML fetch may run.
    return;
  }
  if (kind === "msn") {
    if (!config.msnLiveFetch) throw new Error("msn live fetch is off");
    if (process.env.CLUE_RENDERER !== "true") {
      throw new Error("msn live render only runs in the isolated renderer container (CLUE_RENDERER=true)");
    }
    return;
  }
}

export function mergeAndDedup(records: ClueRecord[]): ClueRecord[] {
  const map = new Map<string, ClueRecord>();
  const noKey: ClueRecord[] = [];
  for (const rec of records) {
    const key = rec.dedupKey;
    if (!key) { noKey.push(rec); continue; }
    const prev = map.get(key);
    if (!prev) { map.set(key, rec); continue; }
    const score = (r: ClueRecord) => (r.status === "verified" ? 2 : r.status === "pending" ? 1 : 0) + (r.publishedAt ? 1 : 0);
    if (score(rec) > score(prev)) map.set(key, rec);
  }
  return [...map.values(), ...noKey];
}
