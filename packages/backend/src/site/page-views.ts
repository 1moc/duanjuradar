// First-party page-view counters. Totals only: never persist raw IP, cookie, user-agent,
// query string, or other user input. Counts are PV, not unique visitors.
import { createHash, createHmac, randomBytes } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";
import { beijingDate } from "@aihot/contracts/time";
import { sql } from "../db.ts";

const TIMEZONE = "Asia/Shanghai";
const RETAIN_DAYS = 400;
const DEDUP_MS = 30 * 60_000;
const VISITOR_RETAIN_DAYS = 31;
const COOKIE_MAX_AGE = VISITOR_RETAIN_DAYS * 86_400;
const HMAC_KEY_ID = "v1";
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 60;
const COOKIE = "dj_pv";
const PATH_MAX = 180;

const dedup = new Map<string, number>();
const rates = new Map<string, number[]>();
let writes = 0;

const BOT = /bot|crawler|spider|crawling|slurp|wget|curl|python-requests|httpclient|monitor|healthcheck|uptime|pingdom|headless|preview|facebookexternalhit|whatsapp|telegram|discord|slackbot|embedly|quora|applebot|bingpreview|duckduckbot|yandex|baiduspider|sogou|bytespider|semrush|ahrefs|mj12bot|dotbot|gptbot|claudebot|anthropic|ccbot|aihot-ssr/i;

const ALLOWED = new Set([
  "/", "/all", "/about", "/agent", "/changelog", "/feedback", "/starred", "/more",
  "/privacy", "/terms", "/daily", "/weekly", "/monthly", "/boards", "/stats",
  "/boards/lists", "/boards/actors", "/boards/movers", "/boards/potential",
  "/boards/tags", "/boards/structure", "/boards/library", "/boards/library/douyin",
  "/boards/library/hema", "/boards/library/xifan",
  "/boards/journal", "/boards/journal/archive",
  "/boards/downloads", "/boards/about",
]);

const ALLOWED_PREFIX = [
  "/items/", "/topics/", "/boards/lists/", "/boards/actors/", "/boards/dramas/",
  "/boards/journal/", "/daily/", "/weekly/", "/monthly/",
];

export function normalizePageViewPath(raw: string): string | null {
  if (typeof raw !== "string") return null;
  let path = raw.trim();
  const cut = path.search(/[?#]/);
  if (cut >= 0) path = path.slice(0, cut);
  if (!path.startsWith("/")) return null;
  try { path = decodeURI(path); } catch { return null; }
  if (path.length > PATH_MAX) return null;
  if (path.includes("\\") || path.includes("..") || path.includes("//") || /[\u0000-\u001f]/.test(path)) return null;
  if (path !== "/") path = path.replace(/\/+$/, "");
  const lower = path.toLowerCase();
  if (
    lower.startsWith("/api") || lower.startsWith("/admin") || lower.startsWith("/og/") ||
    lower.startsWith("/boards-app") || lower.startsWith("/assets") ||
    /\.(?:js|css|map|png|jpe?g|gif|webp|svg|ico|json|xml|txt|html|woff2?)$/i.test(lower) ||
    lower === "/health" || lower === "/favicon.ico" || lower.startsWith("/icon")
  ) return null;
  if (ALLOWED.has(path) || ALLOWED_PREFIX.some((p) => path.startsWith(p))) return path;
  return null;
}

export function isIgnoredPageView(input: { userAgent?: string | null; headers?: Record<string, string | string[] | undefined> }): boolean {
  const ua = String(input.userAgent ?? "");
  if (!ua || BOT.test(ua)) return true;
  const headers = input.headers ?? {};
  const purpose = String(headers["purpose"] ?? headers["sec-purpose"] ?? "");
  if (/prefetch|preview/i.test(purpose)) return true;
  const dest = String(headers["sec-fetch-dest"] ?? "");
  if (dest && dest !== "document" && dest !== "empty") return true;
  return false;
}

function cookieValue(header: string | undefined): string | null {
  if (!header) return null;
  const parts = header.split(";");
  for (const part of parts) {
    const [name, ...rest] = part.trim().split("=");
    if (name === COOKIE) {
      const value = rest.join("=").trim();
      return /^[a-f0-9]{32}$/i.test(value) ? value.toLowerCase() : null;
    }
  }
  return null;
}

function rateLimited(ip: string | undefined): boolean {
  const now = Date.now();
  const key = createHash("sha256").update(`pv-rate|${ip || "unknown"}`).digest("hex").slice(0, 16);
  const recent = (rates.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  rates.set(key, recent);
  if (rates.size > 20_000) rates.clear();
  return recent.length > RATE_LIMIT;
}

function recentlyCounted(visitor: string, path: string): boolean {
  const now = Date.now();
  if (dedup.size > 50_000) {
    for (const [k, at] of dedup) if (now - at > DEDUP_MS) dedup.delete(k);
  }
  const key = `${visitor}|${path}`;
  const prev = dedup.get(key);
  if (prev && now - prev < DEDUP_MS) return true;
  dedup.set(key, now);
  return false;
}

export function pageViewCookie(value: string): string {
  return `${COOKIE}=${value}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax; HttpOnly`;
}

export type RecordPageViewResult = { recorded: boolean; setCookie?: string };

export type ClientAddressInput = {
  remoteAddress?: string | null;
  headers?: Record<string, string | string[] | undefined>;
};

function headerValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return String(value[0] ?? "");
  return String(value ?? "");
}

/** Normalize a textual address. IPv4-mapped IPv6 becomes IPv4. Invalid values are dropped. */
export function normalizeIpAddress(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let ip = raw.trim();
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  const v4port = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(ip);
  if (v4port) ip = v4port[1]!;
  if (ip.toLowerCase().startsWith("::ffff:")) {
    const v4 = ip.slice(7);
    if (isIPv4(v4)) return v4;
  }
  if (isIPv4(ip)) return ip;
  if (isIPv6(ip)) return ip.toLowerCase();
  return null;
}

function isTrustedProxy(ip: string): boolean {
  const extra = (process.env.PAGE_VIEW_TRUSTED_PROXIES ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  if (extra.includes(ip)) return true;
  if (ip === "127.0.0.1" || ip === "::1") return true;
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (v4) {
    const a = Number(v4[1]); const b = Number(v4[2]);
    if (a === 10 || a === 127) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    return false;
  }
  return ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80:");
}

/**
 * Client IP from a trusted nginx / local web hop only. Untrusted peers cannot mint counts
 * by sending X-Forwarded-For or X-Real-IP. Never fall back to the proxy's own address.
 */
export function resolveClientIp(input: ClientAddressInput): string | null {
  const remote = normalizeIpAddress(input.remoteAddress ?? null);
  const real = normalizeIpAddress(headerValue(input.headers?.["x-real-ip"]));
  const forwarded = headerValue(input.headers?.["x-forwarded-for"])
    .split(",")
    .map((part) => normalizeIpAddress(part.trim()))
    .filter((part): part is string => !!part);
  if (remote && isTrustedProxy(remote)) {
    if (real) return real;
    if (forwarded.length) return forwarded[forwarded.length - 1]!;
    return null;
  }
  return remote;
}

function hmacSecret(): string | null {
  const secret = process.env.PAGE_VIEW_HMAC_SECRET?.trim() ?? "";
  return secret.length >= 16 ? secret : null;
}

function hmacId(kind: "visitor" | "ip", value: string): string | null {
  const secret = hmacSecret();
  if (!secret) return null;
  return `${HMAC_KEY_ID}:${createHmac("sha256", secret).update(`${kind}:${value}`).digest("hex")}`;
}

export async function recordPageView(input: {
  path: string;
  cookieHeader?: string | null;
  userAgent?: string | null;
  /** Pre-resolved address for tests. The HTTP route should pass remoteAddress + headers instead. */
  ip?: string | null;
  remoteAddress?: string | null;
  headers?: Record<string, string | string[] | undefined>;
}): Promise<RecordPageViewResult> {
  if (isIgnoredPageView(input)) return { recorded: false };
  const path = normalizePageViewPath(input.path);
  if (!path) return { recorded: false };
  const clientIp = (input.remoteAddress != null || input.headers)
    ? resolveClientIp({ remoteAddress: input.remoteAddress, headers: input.headers })
    : normalizeIpAddress(input.ip);
  if (rateLimited(clientIp ?? undefined)) return { recorded: false };
  let visitor = cookieValue(input.cookieHeader ?? undefined);
  let setCookie: string | undefined;
  if (!visitor) {
    visitor = randomBytes(16).toString("hex");
    setCookie = pageViewCookie(visitor);
  }
  if (recentlyCounted(visitor, path)) return { recorded: false, setCookie };
  const visitorHash = hmacId("visitor", visitor);
  const ipHash = clientIp ? hmacId("ip", clientIp) : null;
  await sql`
    INSERT INTO page_view_days (day, path, views)
    VALUES ((timezone(${TIMEZONE}, now()))::date, ${path}, 1)
    ON CONFLICT (day, path) DO UPDATE SET views = page_view_days.views + 1
  `;
  await sql`
    INSERT INTO site_stats_meta (key, value_at)
    VALUES ('collection_started_at', now())
    ON CONFLICT (key) DO NOTHING
  `;
  if (visitorHash) {
    await sql`
      INSERT INTO page_view_visitors (day, visitor_hash, ip_hash)
      VALUES ((timezone(${TIMEZONE}, now()))::date, ${visitorHash}, ${ipHash})
      ON CONFLICT (day, visitor_hash) DO NOTHING
    `;
    await sql`
      INSERT INTO site_stats_meta (key, value_at)
      VALUES ('visitor_metrics_started_at', now())
      ON CONFLICT (key) DO NOTHING
    `;
  }
  writes += 1;
  if (writes % 200 === 1) {
    await sql`DELETE FROM page_view_days WHERE day < (timezone(${TIMEZONE}, now()))::date - (${String(RETAIN_DAYS) + " days"})::interval`;
    await sql`DELETE FROM page_view_visitors WHERE day < (timezone(${TIMEZONE}, now()))::date - (${String(VISITOR_RETAIN_DAYS) + " days"})::interval`;
  }
  return { recorded: true, setCookie };
}

export type VisitorWindow = {
  visitors: number | null;
  ips: number | null;
  daysCovered: number;
  expectedDays: number;
  complete: boolean;
  since: string | null;
};

export type PageViewStats = {
  metric: "pv";
  timezone: typeof TIMEZONE;
  collectionStartedAt: string | null;
  visitorMetricsStartedAt: string | null;
  today: { day: string; views: number; visitors: number | null; ips: number | null };
  days: Array<{ day: string; views: number }>;
  last7: number;
  last30: number;
  last7Visitors: VisitorWindow;
  last30Visitors: VisitorWindow;
  pages: Array<{ path: string; today: number; last7: number; last30: number }>;
};

function isoOrNull(value: Date | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

function visitorWindow(
  startedAt: Date | undefined,
  today: string,
  expectedDays: number,
  visitors: number | null,
  ips: number | null,
): VisitorWindow {
  const since = isoOrNull(startedAt);
  if (!startedAt) {
    return { visitors: null, ips: null, daysCovered: 0, expectedDays, complete: false, since: null };
  }
  const start = beijingDate(startedAt);
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = today.split("-").map(Number);
  const available = Number.isFinite(sy) && Number.isFinite(ey)
    ? Math.floor((Date.UTC(ey!, em! - 1, ed!) - Date.UTC(sy!, sm! - 1, sd!)) / 86_400_000) + 1
    : 0;
  const daysCovered = Math.max(0, Math.min(expectedDays, available));
  return { visitors, ips, daysCovered, expectedDays, complete: available >= expectedDays, since };
}

export async function loadPageViewStats(): Promise<PageViewStats> {
  const started = await sql<{ key: string; value_at: Date }[]>`
    SELECT key, value_at FROM site_stats_meta WHERE key IN ('collection_started_at', 'visitor_metrics_started_at')
  `;
  const startedAt = started.find((r) => r.key === "collection_started_at")?.value_at;
  const visitorStartedAt = started.find((r) => r.key === "visitor_metrics_started_at")?.value_at;
  const days = await sql<{ day: string; views: number }[]>`
    WITH series AS (
      SELECT ((timezone(${TIMEZONE}, now()))::date - g.d) AS day
      FROM generate_series(0, 29) AS g(d)
    )
    SELECT series.day::text AS day, COALESCE(SUM(page_view_days.views), 0)::int AS views
    FROM series
    LEFT JOIN page_view_days ON page_view_days.day = series.day
    GROUP BY series.day
    ORDER BY series.day
  `;
  const pages = await sql<{ path: string; today: number; last7: number; last30: number }[]>`
    SELECT
      path,
      COALESCE(SUM(views) FILTER (WHERE day = (timezone(${TIMEZONE}, now()))::date), 0)::int AS today,
      COALESCE(SUM(views) FILTER (WHERE day > (timezone(${TIMEZONE}, now()))::date - 7), 0)::int AS last7,
      COALESCE(SUM(views) FILTER (WHERE day > (timezone(${TIMEZONE}, now()))::date - 30), 0)::int AS last30
    FROM page_view_days
    WHERE day > (timezone(${TIMEZONE}, now()))::date - 30
    GROUP BY path
    ORDER BY last30 DESC, path
    LIMIT 50
  `;
  const today = days.at(-1) ?? { day: "", views: 0 };
  const last7 = days.slice(-7).reduce((n, d) => n + d.views, 0);
  const last30 = days.reduce((n, d) => n + d.views, 0);
  let todayVisitors: number | null = null;
  let todayIps: number | null = null;
  let last7Visitors: number | null = null;
  let last7Ips: number | null = null;
  let last30Visitors: number | null = null;
  let last30Ips: number | null = null;
  if (visitorStartedAt) {
    const uniques = await sql<{
      today_visitors: number; today_ips: number;
      last7_visitors: number; last7_ips: number;
      last30_visitors: number; last30_ips: number;
    }[]>`
      SELECT
        count(DISTINCT visitor_hash) FILTER (WHERE day = (timezone(${TIMEZONE}, now()))::date)::int AS today_visitors,
        count(DISTINCT ip_hash) FILTER (WHERE day = (timezone(${TIMEZONE}, now()))::date AND ip_hash IS NOT NULL)::int AS today_ips,
        count(DISTINCT visitor_hash) FILTER (WHERE day > (timezone(${TIMEZONE}, now()))::date - 7)::int AS last7_visitors,
        count(DISTINCT ip_hash) FILTER (WHERE day > (timezone(${TIMEZONE}, now()))::date - 7 AND ip_hash IS NOT NULL)::int AS last7_ips,
        count(DISTINCT visitor_hash) FILTER (WHERE day > (timezone(${TIMEZONE}, now()))::date - 30)::int AS last30_visitors,
        count(DISTINCT ip_hash) FILTER (WHERE day > (timezone(${TIMEZONE}, now()))::date - 30 AND ip_hash IS NOT NULL)::int AS last30_ips
      FROM page_view_visitors
      WHERE day >= (timezone(${TIMEZONE}, ${visitorStartedAt}))::date
    `;
    const row = uniques[0];
    todayVisitors = row?.today_visitors ?? 0;
    todayIps = row?.today_ips ?? 0;
    last7Visitors = row?.last7_visitors ?? 0;
    last7Ips = row?.last7_ips ?? 0;
    last30Visitors = row?.last30_visitors ?? 0;
    last30Ips = row?.last30_ips ?? 0;
  }
  return {
    metric: "pv",
    timezone: TIMEZONE,
    collectionStartedAt: isoOrNull(startedAt),
    visitorMetricsStartedAt: isoOrNull(visitorStartedAt),
    today: { ...today, visitors: todayVisitors, ips: todayIps },
    days,
    last7,
    last30,
    last7Visitors: visitorWindow(visitorStartedAt, today.day, 7, last7Visitors, last7Ips),
    last30Visitors: visitorWindow(visitorStartedAt, today.day, 30, last30Visitors, last30Ips),
    pages,
  };
}

/** Test helper: drop in-memory dedup and rate windows. */
export type PublicVisitors = {
  timezone: typeof TIMEZONE;
  /** Distinct visitors still retained. Null when UV collection has not started or the read failed. */
  visitors: number | null;
  /** Days that have visitor rows. Days without rows are omitted, not filled with 0. */
  days: Array<{ day: string; visitors: number }>;
  visitorMetricsStartedAt: string | null;
};

/**
 * Public aggregate only. No hashes, cookies, or addresses. A failed read or a site that has not
 * started UV collection returns visitors: null so the page can leave the number blank.
 */
export async function loadPublicVisitors(): Promise<PublicVisitors> {
  const empty = (started: string | null): PublicVisitors => ({
    timezone: TIMEZONE, visitors: null, days: [], visitorMetricsStartedAt: started,
  });
  try {
    const started = await sql<{ value_at: Date }[]>`
      SELECT value_at FROM site_stats_meta WHERE key = 'visitor_metrics_started_at'
    `;
    const startedAt = started[0]?.value_at;
    if (!startedAt) return empty(null);
    const days = await sql<{ day: string; visitors: number }[]>`
      SELECT day::text AS day, count(DISTINCT visitor_hash)::int AS visitors
      FROM page_view_visitors
      WHERE day >= (timezone(${TIMEZONE}, ${startedAt}))::date
      GROUP BY day
      ORDER BY day
    `;
    const total = await sql<{ visitors: number }[]>`
      SELECT count(DISTINCT visitor_hash)::int AS visitors
      FROM page_view_visitors
      WHERE day >= (timezone(${TIMEZONE}, ${startedAt}))::date
    `;
    const visitors = total[0]?.visitors;
    return {
      timezone: TIMEZONE,
      visitors: typeof visitors === "number" ? visitors : null,
      days: days.filter((row) => typeof row.visitors === "number"),
      visitorMetricsStartedAt: new Date(startedAt).toISOString(),
    };
  } catch {
    return empty(null);
  }
}

export function resetPageViewMemory(): void {
  dedup.clear();
  rates.clear();
  writes = 0;
}

/** Short cache so a list and a detail opened together share the same total without N+1 queries. */
const ITEM_VIEW_CACHE_MS = 20_000;
const itemViewCache = new Map<string, { at: number; views: number }>();
/** Test hook: how many aggregate SELECTs ran since the last reset. */
export let itemViewQueryCount = 0;

export function resetItemPageViewCache(): void {
  itemViewCache.clear();
  itemViewQueryCount = 0;
}

export function itemPageViewPath(id: string): string | null {
  if (!id || /[^A-Za-z0-9_-]/.test(id)) return null;
  return normalizePageViewPath(`/items/${id}`);
}

/**
 * First-party PV totals for article detail paths only (`/items/:id`).
 * Trailing slashes collapse onto the same canonical path. Missing rows are 0, not omitted.
 * A failed query returns ok: false so callers can show 未知 instead of inventing 0.
 * Totals start at collection_started_at and only include days still retained (400 days).
 */
export async function loadItemPageViews(ids: string[]): Promise<
  { ok: true; counts: Map<string, number> } | { ok: false }
> {
  const unique = [...new Set(ids.filter((id) => itemPageViewPath(id)))];
  const counts = new Map<string, number>();
  if (!unique.length) return { ok: true, counts };
  const now = Date.now();
  const missing: string[] = [];
  for (const id of unique) {
    const hit = itemViewCache.get(id);
    if (hit && now - hit.at < ITEM_VIEW_CACHE_MS) counts.set(id, hit.views);
    else missing.push(id);
  }
  if (!missing.length) return { ok: true, counts };
  const paths: string[] = [];
  const pathToId = new Map<string, string>();
  for (const id of missing) {
    const path = itemPageViewPath(id)!;
    paths.push(path);
    pathToId.set(path, id);
    pathToId.set(`${path}/`, id);
  }
  try {
    itemViewQueryCount += 1;
    const rows = await sql<{ path: string; views: number }[]>`
      SELECT regexp_replace(path, '/+$', '') AS path, SUM(views)::int AS views
      FROM page_view_days
      WHERE regexp_replace(path, '/+$', '') = ANY(${[...new Set(paths)]}::text[])
        AND day >= COALESCE(
          (SELECT (timezone(${TIMEZONE}, value_at))::date FROM site_stats_meta WHERE key = 'collection_started_at'),
          (timezone(${TIMEZONE}, now()))::date
        )
      GROUP BY 1
    `;
    const found = new Map<string, number>();
    for (const row of rows) {
      const id = pathToId.get(row.path) ?? pathToId.get(row.path.replace(/\/+$/, ""));
      if (id) found.set(id, (found.get(id) ?? 0) + Number(row.views));
    }
    for (const id of missing) {
      const views = found.get(id) ?? 0;
      itemViewCache.set(id, { at: now, views });
      counts.set(id, views);
    }
    return { ok: true, counts };
  } catch {
    return { ok: false };
  }
}

export async function attachItemViews<T extends { id: string }>(items: T[]): Promise<(T & { views: number | null })[]> {
  if (!items.length) return [];
  const result = await loadItemPageViews(items.map((item) => item.id));
  if (!result.ok) return items.map((item) => ({ ...item, views: null }));
  return items.map((item) => ({ ...item, views: result.counts.get(item.id) ?? 0 }));
}

