/**
 * Stateful rotation and cooldown for MSN detail renders and publisher re-verification.
 * Pure selection rules; I/O is load/save only. No live fetch, no model calls.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { normalizeArticleUrl } from "./clue-discovery.ts";

export const CLUE_RENDER_COOLDOWN_MS = 12 * 60 * 60 * 1000;
export const CLUE_PUBLISHER_COOLDOWN_MS = 12 * 60 * 60 * 1000;
export const CLUE_PUBLISHER_FETCH_FAIL_COOLDOWN_MS = 6 * 60 * 60 * 1000;
export const CLUE_MAX_RETRY_ATTEMPTS = 4;

/** Deterministic industry title gate used before spending a detail-render slot. */
const INDUSTRY_TITLE = /短剧|微短剧|竖屏剧/;

export function isLikelyShortDramaTitle(title: string | null | undefined): boolean {
  return INDUSTRY_TITLE.test(title ?? "");
}

export interface VisitRecord {
  lastAttemptAt: string;
  attempts: number;
  lastResult: string;
  publisherUrl?: string | null;
  msnUrl?: string | null;
}

export interface RotationState {
  updatedAt: string;
  msnArticles: Record<string, VisitRecord>;
  publishers: Record<string, VisitRecord>;
}

export function emptyRotationState(): RotationState {
  return { updatedAt: "1970-01-01T00:00:00.000Z", msnArticles: {}, publishers: {} };
}

export function rotationKey(raw: string | null | undefined): string | null {
  return normalizeArticleUrl(raw) ?? (raw ? raw : null);
}

export function isOnCooldown(
  record: VisitRecord | undefined,
  now: Date,
  cooldownMs: number,
  maxAttempts = CLUE_MAX_RETRY_ATTEMPTS,
): { blocked: boolean; reason: "cooldown" | "retry-exhausted" | null } {
  if (!record) return { blocked: false, reason: null };
  if (record.attempts >= maxAttempts) return { blocked: true, reason: "retry-exhausted" };
  const last = Date.parse(record.lastAttemptAt);
  if (!Number.isFinite(last)) return { blocked: false, reason: null };
  if (now.getTime() - last < cooldownMs) return { blocked: true, reason: "cooldown" };
  return { blocked: false, reason: null };
}

export function publisherCooldownMs(lastResult: string | undefined): number {
  if (lastResult && lastResult.includes("fetch-failed")) return CLUE_PUBLISHER_FETCH_FAIL_COOLDOWN_MS;
  return CLUE_PUBLISHER_COOLDOWN_MS;
}

export interface RotationCandidate {
  title: string;
  url: string;
}

export interface RotationDecision {
  selected: RotationCandidate[];
  skipped: Array<{ title: string; url: string; reason: string }>;
}

/**
 * Pick up to `limit` MSN article URLs to render: skip non-industry titles and
 * items still in cooldown, prefer never-tried, then oldest attempt.
 */
export function selectMsnArticlesToRender(
  candidates: RotationCandidate[],
  state: RotationState,
  now: Date,
  limit: number,
  cooldownMs = CLUE_RENDER_COOLDOWN_MS,
): RotationDecision {
  const skipped: RotationDecision["skipped"] = [];
  const eligible: Array<RotationCandidate & { last: number; attempts: number }> = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    const key = rotationKey(item.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!isLikelyShortDramaTitle(item.title)) {
      skipped.push({ ...item, url: key, reason: "non-industry-title-skip-detail" });
      continue;
    }
    const record = state.msnArticles[key];
    const gate = isOnCooldown(record, now, cooldownMs);
    if (gate.blocked) {
      skipped.push({
        ...item,
        url: key,
        reason: gate.reason === "retry-exhausted" ? "detail-render-retry-exhausted" : "detail-render-cooldown",
      });
      continue;
    }
    eligible.push({
      ...item,
      url: key,
      last: record ? Date.parse(record.lastAttemptAt) || 0 : 0,
      attempts: record?.attempts ?? 0,
    });
  }
  eligible.sort((a, b) => {
    if (a.attempts === 0 && b.attempts !== 0) return -1;
    if (b.attempts === 0 && a.attempts !== 0) return 1;
    if (a.attempts === 0 && b.attempts === 0) return 0; // keep topic order for first-time items
    return a.last - b.last;
  });
  return { selected: eligible.slice(0, Math.max(0, limit)).map(({ title, url }) => ({ title, url })), skipped };
}

export function recordMsnArticleVisit(
  state: RotationState,
  url: string,
  now: Date,
  lastResult: string,
  publisherUrl?: string | null,
): RotationState {
  const key = rotationKey(url);
  if (!key) return state;
  const prev = state.msnArticles[key];
  state.msnArticles[key] = {
    lastAttemptAt: now.toISOString(),
    attempts: (prev?.attempts ?? 0) + 1,
    lastResult,
    publisherUrl: publisherUrl ?? prev?.publisherUrl ?? null,
    msnUrl: key,
  };
  state.updatedAt = now.toISOString();
  return state;
}

export function recordPublisherVisit(
  state: RotationState,
  url: string,
  now: Date,
  lastResult: string,
  msnUrl?: string | null,
): RotationState {
  const key = rotationKey(url);
  if (!key) return state;
  const prev = state.publishers[key];
  state.publishers[key] = {
    lastAttemptAt: now.toISOString(),
    attempts: (prev?.attempts ?? 0) + 1,
    lastResult,
    msnUrl: msnUrl ?? prev?.msnUrl ?? null,
    publisherUrl: key,
  };
  state.updatedAt = now.toISOString();
  return state;
}

export function knownPublisherUrl(state: RotationState, msnUrl: string | null | undefined): string | null {
  const key = rotationKey(msnUrl);
  if (!key) return null;
  return state.msnArticles[key]?.publisherUrl ?? null;
}

export function loadRotationState(path: string): RotationState {
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as RotationState;
    return {
      updatedAt: raw.updatedAt || emptyRotationState().updatedAt,
      msnArticles: raw.msnArticles ?? {},
      publishers: raw.publishers ?? {},
    };
  } catch {
    return emptyRotationState();
  }
}

export function saveRotationState(path: string, state: RotationState, now = new Date()): void {
  mkdirSync(dirname(path), { recursive: true });
  const next = { ...state, updatedAt: now.toISOString() };
  writeFileSync(path, JSON.stringify(next, null, 2) + "\n");
}
