// Official Douyin short-drama billboard, guest GET only.
// Magic H5 public endpoints under /aweme/v1/series/: billboard, suggestion (first page), topic/cards.
// No watched/list (that needs a login), no X-Bogus / a_bogus / msToken, no novelcatch, no open-platform key.
// billboard_type distinguishes the lists. A bare `type` query is ignored by the guest API and would
// return the hot list for both calls, so the server sends billboard_type and still caps the result
// at 7 hottest and 4 newest.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "@aihot/backend/config";
import { guardedFetch, requireOk } from "@aihot/backend/lib/http-fetch";
import { EDITION_PUBLIC_DIR } from "../edition-status.ts";

const ORIGIN = "https://api.amemv.com";
export const DOUYIN_BILLBOARD_URL = `${ORIGIN}/aweme/v1/series/billboard/`;
export const DOUYIN_SUGGESTION_URL = `${ORIGIN}/aweme/v1/series/suggestion/?cursor=0&count=12`;
export const DOUYIN_TOPIC_URL = `${ORIGIN}/aweme/v1/series/topic/cards/?topic_row=1&cursor=0&count=13&need_all_topics=true`;
export const DOUYIN_HOT_URL = `${DOUYIN_BILLBOARD_URL}?billboard_type=1&count=10`;
export const DOUYIN_NEW_URL = `${DOUYIN_BILLBOARD_URL}?billboard_type=2&count=10`;
export const DOUYIN_SOURCE_URL = DOUYIN_BILLBOARD_URL;

const HOT_CAP = 7;
const NEW_CAP = 4;
const TTL_MS = 15 * 60 * 1000;

export type DouyinGetter = (url: string) => Promise<{ status: number; body: string }>;

export type DouyinSeries = {
  id: string;
  title: string;
  cover: string | null;
  synopsis: string | null;
  account: string | null;
  episodes: number | null;
  tags: string[];
  play_vv: number | null;
  collect_vv: number | null;
  /** Present only on billboard rows. Never filled in for recommendation or topic cards. */
  hot_value: number | null;
  share_url: string | null;
  hot_rank: number | null;
  new_rank: number | null;
  topics: string[];
  /** Saved observations from the scheduled guest fetch. Live responses leave this empty. */
  history?: DouyinPoint[];
};

export type DouyinPoint = {
  at: string;
  hot_value?: number;
  play_vv?: number;
  collect_vv?: number;
  hot_rank?: number;
  new_rank?: number;
};

export type DouyinTopicBoard = {
  name: string;
  series: DouyinSeries[];
};

export type DouyinSnapshot = {
  hot: DouyinSeries[];
  newest: DouyinSeries[];
  library: DouyinSeries[];
  /** Official suggestion order. Empty when that list was not in the snapshot. */
  suggestion: DouyinSeries[];
  /** Official topic cards, in response order. Names come from the payload. */
  topics: DouyinTopicBoard[];
};

export type DouyinLoad =
  | { ok: true; fetchedAt: string; sourceUrl: string; data: DouyinSnapshot }
  | { ok: false; reason: "upstream_unavailable" | "invalid"; message: string; fetchedAt: string; sourceUrl: string };

let injected: DouyinGetter | null = null;
let cache: { at: number; result: DouyinLoad } | null = null;
let fileCache: { mtime: number; result: DouyinLoad } | null = null;

export function setDouyinGetter(getter: DouyinGetter | null): void {
  injected = getter;
  cache = null;
}

export function clearDouyinCache(): void {
  cache = null;
  fileCache = null;
}

const COVER_HOSTS = ["douyinpic.com", "douyinstatic.com", "byteimg.com", "ibyteimg.com", "bytecdn.cn", "pstatp.com", "bytegecko.com"];

export function isDouyinCoverUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    return COVER_HOSTS.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

/** Official share_info.share_url only. Never assembled by hand. */
export function officialDouyinShareUrl(seriesId: string, raw: string | null | undefined): string | null {
  if (!seriesId || !raw) return null;
  if (/[\u0000-\u001F]/.test(raw) || /^\s*javascript:/i.test(raw) || /^\s*data:/i.test(raw)) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host !== "www.iesdouyin.com" && host !== "iesdouyin.com") return null;
  if (!url.pathname.includes(seriesId) && !url.searchParams.get("object_id")?.includes(seriesId)) return null;
  url.hash = "";
  return url.toString();
}

/**
 * Titles match across 红果 and 抖音 only after dropping a leading 「短剧 ·」 and book-title or
 * quotation marks. Anything left must be identical. Near-misses stay unmatched.
 */
export function normalizeDramaTitle(title: string): string {
  let text = title.normalize("NFKC").trim();
  text = text.replace(/^短剧[\s·・•.．。\-—–_]+/u, "");
  text = text.replace(/[《》「」『』“”"'‘’]/g, "");
  return text.replace(/\s+/g, "");
}

export function matchDramaTitle<T extends { id: string; title: string }>(title: string, candidates: readonly T[]): T | null {
  const key = normalizeDramaTitle(title);
  if (!key) return null;
  const hits = candidates.filter((item) => item.title && normalizeDramaTitle(item.title) === key);
  return hits.length === 1 ? hits[0]! : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function asStr(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asNum(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function seriesId(value: unknown): string | null {
  return typeof value === "string" && /^\d{6,32}$/.test(value) ? value : null;
}

function coverOf(raw: Record<string, unknown>): string | null {
  const cover = asRecord(raw.cover_url);
  const list = Array.isArray(cover?.url_list) ? cover.url_list : [];
  for (const item of list) {
    const url = asStr(item);
    if (url && isDouyinCoverUrl(url)) return url;
  }
  return null;
}

function tagsOf(raw: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const key of ["series_content_types_new", "series_content_types"]) {
    const list = Array.isArray(raw[key]) ? raw[key] : [];
    for (const item of list) {
      const name = asStr(asRecord(item)?.name);
      if (name && !out.includes(name)) out.push(name);
    }
  }
  return out.slice(0, 8);
}

function parseSeries(raw: unknown, opts: { rankHot?: boolean }): DouyinSeries | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = seriesId(row.series_id);
  const title = asStr(row.series_name) ?? asStr(row.real_name);
  if (!id || !title) return null;
  const stats = asRecord(row.stats) ?? {};
  const author = asRecord(row.author) ?? {};
  const share = asRecord(row.share_info) ?? {};
  const hot = Object.prototype.hasOwnProperty.call(row, "hot_value") ? asNum(row.hot_value) : null;
  return {
    id,
    title,
    cover: coverOf(row),
    synopsis: asStr(row.desc),
    account: asStr(author.nickname),
    episodes: asNum(stats.total_episode),
    tags: tagsOf(row),
    play_vv: asNum(stats.play_vv),
    collect_vv: asNum(stats.collect_vv),
    hot_value: opts.rankHot ? hot : null,
    share_url: officialDouyinShareUrl(id, asStr(share.share_url)),
    hot_rank: null,
    new_rank: null,
    topics: [],
  };
}

function parseBillboard(body: string, cap: number): DouyinSeries[] | null {
  let raw: unknown;
  try { raw = JSON.parse(body); } catch { return null; }
  const data = asRecord(raw);
  if (!data || data.status_code !== 0 || !Array.isArray(data.series_infos)) return null;
  const rows: DouyinSeries[] = [];
  for (const item of data.series_infos) {
    const series = parseSeries(item, { rankHot: true });
    if (series) rows.push(series);
    if (rows.length >= cap) break;
  }
  return rows;
}

function parseSuggestion(body: string): DouyinSeries[] | null {
  let raw: unknown;
  try { raw = JSON.parse(body); } catch { return null; }
  const data = asRecord(raw);
  if (!data || data.status_code !== 0 || !Array.isArray(data.series_infos)) return null;
  const rows: DouyinSeries[] = [];
  for (const item of data.series_infos) {
    const series = parseSeries(item, { rankHot: false });
    if (series) rows.push(series);
  }
  return rows;
}

function parseTopics(body: string): Array<{ name: string; series: DouyinSeries[] }> | null {
  let raw: unknown;
  try { raw = JSON.parse(body); } catch { return null; }
  const data = asRecord(raw);
  if (!data || data.status_code !== 0 || !Array.isArray(data.series_topic_cards)) return null;
  const cards: Array<{ name: string; series: DouyinSeries[] }> = [];
  for (const card of data.series_topic_cards) {
    const row = asRecord(card);
    if (!row || !Array.isArray(row.series_infos)) return null;
    const name = asStr(row.topic_name) ?? "";
    const series: DouyinSeries[] = [];
    for (const item of row.series_infos) {
      const parsed = parseSeries(item, { rankHot: false });
      if (parsed) series.push(parsed);
    }
    cards.push({ name, series });
  }
  return cards;
}

export function buildDouyinSnapshot(parts: {
  hotBody: string;
  newBody: string;
  suggestionBody: string;
  topicBody: string;
}): DouyinSnapshot | null {
  const hot = parseBillboard(parts.hotBody, HOT_CAP);
  const newest = parseBillboard(parts.newBody, NEW_CAP);
  const suggestion = parseSuggestion(parts.suggestionBody);
  const topics = parseTopics(parts.topicBody);
  if (!hot || !newest || !suggestion || !topics) return null;
  hot.forEach((row, index) => { row.hot_rank = index + 1; });
  newest.forEach((row, index) => { row.new_rank = index + 1; });
  const library = new Map<string, DouyinSeries>();
  const put = (row: DouyinSeries, topic?: string) => {
    const prev = library.get(row.id);
    if (!prev) {
      library.set(row.id, { ...row, topics: topic ? [topic] : [] });
      return;
    }
    if (row.hot_rank != null) prev.hot_rank = row.hot_rank;
    if (row.new_rank != null) prev.new_rank = row.new_rank;
    if (row.hot_value != null) prev.hot_value = row.hot_value;
    if (!prev.cover && row.cover) prev.cover = row.cover;
    if (!prev.synopsis && row.synopsis) prev.synopsis = row.synopsis;
    if (!prev.share_url && row.share_url) prev.share_url = row.share_url;
    if (!prev.account && row.account) prev.account = row.account;
    if (prev.play_vv == null && row.play_vv != null) prev.play_vv = row.play_vv;
    if (prev.collect_vv == null && row.collect_vv != null) prev.collect_vv = row.collect_vv;
    if (prev.episodes == null && row.episodes != null) prev.episodes = row.episodes;
    for (const tag of row.tags) if (!prev.tags.includes(tag)) prev.tags.push(tag);
    if (topic && !prev.topics.includes(topic)) prev.topics.push(topic);
  };
  for (const row of hot) put(row);
  for (const row of newest) put(row);
  for (const row of suggestion) put(row);
  for (const card of topics) for (const row of card.series) put(row, card.name || undefined);
  return { hot, newest, library: [...library.values()], suggestion, topics };
}

async function defaultGet(url: string): Promise<{ status: number; body: string }> {
  const res = requireOk(await guardedFetch(url, {
    timeoutMs: 12_000,
    maxBytes: 3_000_000,
    headers: { accept: "application/json" },
  }), url);
  return { status: res.status, body: res.text() };
}

export function douyinDataDir(): string {
  return path.join(REPO_ROOT, EDITION_PUBLIC_DIR, "data/douyin");
}

function numOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function pointOf(raw: unknown): DouyinPoint | null {
  const row = asRecord(raw);
  const at = row ? asStr(row.at) : null;
  if (!row || !at) return null;
  const point: DouyinPoint = { at };
  const hot = numOrNull(row.hot_value);
  const play = numOrNull(row.play_vv);
  const collect = numOrNull(row.collect_vv);
  const hotRank = numOrNull(row.hot_rank);
  const newRank = numOrNull(row.new_rank);
  if (hot != null) point.hot_value = hot;
  if (play != null) point.play_vv = play;
  if (collect != null) point.collect_vv = collect;
  if (hotRank != null) point.hot_rank = hotRank;
  if (newRank != null) point.new_rank = newRank;
  return point;
}

/** Read the catalog written by scripts/douyin_update.py. Missing directory means the job has not run. */
export function readDouyinStore(dir: string): DouyinLoad | null {
  const catalogPath = path.join(dir, "catalog.json");
  if (!existsSync(catalogPath)) return null;
  const fetchedAt = new Date().toISOString();
  let catalog: Record<string, unknown>;
  try {
    catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: "invalid", message: "抖音剧库文件不是 JSON", fetchedAt, sourceUrl: DOUYIN_SOURCE_URL };
  }
  const seriesRaw = asRecord(catalog.series);
  if (!seriesRaw) {
    return { ok: false, reason: "invalid", message: "抖音剧库缺少剧目", fetchedAt, sourceUrl: DOUYIN_SOURCE_URL };
  }
  let historyRaw: Record<string, unknown> = {};
  const historyPath = path.join(dir, "history.json");
  if (existsSync(historyPath)) {
    try {
      const parsed = JSON.parse(readFileSync(historyPath, "utf8")) as Record<string, unknown>;
      historyRaw = asRecord(parsed.series) ?? {};
    } catch {
      historyRaw = {};
    }
  }
  const library: DouyinSeries[] = [];
  for (const [id, value] of Object.entries(seriesRaw)) {
    const row = asRecord(value);
    const title = row ? asStr(row.title) : null;
    if (!row || !seriesId(id) || !title) continue;
    const history = Array.isArray(historyRaw[id]) ? historyRaw[id].map(pointOf).filter((point): point is DouyinPoint => point != null) : [];
    library.push({
      id,
      title,
      cover: isDouyinCoverUrl(asStr(row.cover)) ? asStr(row.cover) : null,
      synopsis: asStr(row.synopsis),
      account: asStr(row.account),
      episodes: numOrNull(row.episodes),
      tags: Array.isArray(row.tags) ? row.tags.filter((tag): tag is string => typeof tag === "string").slice(0, 8) : [],
      play_vv: numOrNull(row.play_vv),
      collect_vv: numOrNull(row.collect_vv),
      hot_value: numOrNull(row.hot_value),
      share_url: officialDouyinShareUrl(id, asStr(row.share_url)),
      hot_rank: numOrNull(row.hot_rank),
      new_rank: numOrNull(row.new_rank),
      topics: Array.isArray(row.topics) ? row.topics.filter((tag): tag is string => typeof tag === "string") : [],
      history,
    });
  }
  const hot = library.filter((item) => item.hot_rank != null).sort((a, b) => (a.hot_rank ?? 0) - (b.hot_rank ?? 0)).slice(0, 7);
  const newest = library.filter((item) => item.new_rank != null).sort((a, b) => (a.new_rank ?? 0) - (b.new_rank ?? 0)).slice(0, 4);
  const byId = new Map(library.map((item) => [item.id, item]));
  const boards = currentBoards(catalog, dir, byId);
  const updated = asStr(catalog.updated_at) ?? fetchedAt;
  return {
    ok: true,
    fetchedAt: updated,
    sourceUrl: asStr(catalog.source) ?? DOUYIN_SOURCE_URL,
    data: { hot, newest, library, suggestion: boards.suggestion, topics: boards.topics },
  };
}

const SNAPSHOT_NAME = /^\d{8}T\d{6}[+-]\d{4}\.json$/;

function seriesFromRef(item: unknown, byId: Map<string, DouyinSeries>): DouyinSeries | null {
  const row = asRecord(item);
  const id = typeof item === "string" ? seriesId(item) : seriesId(row?.series_id);
  if (!id) return null;
  const known = byId.get(id);
  if (known) return known;
  const title = row ? asStr(row.title) : null;
  if (!title) return null;
  return {
    id,
    title,
    cover: null,
    synopsis: null,
    account: null,
    episodes: null,
    tags: [],
    play_vv: numOrNull(row?.play_vv),
    collect_vv: numOrNull(row?.collect_vv),
    hot_value: numOrNull(row?.hot_value),
    share_url: null,
    hot_rank: null,
    new_rank: null,
    topics: [],
  };
}

function orderedFrom(raw: unknown, byId: Map<string, DouyinSeries>): DouyinSeries[] {
  if (!Array.isArray(raw)) return [];
  const out: DouyinSeries[] = [];
  for (const item of raw) {
    const series = seriesFromRef(item, byId);
    if (series) out.push(series);
  }
  return out;
}

function topicsFrom(raw: unknown, byId: Map<string, DouyinSeries>): DouyinTopicBoard[] {
  if (!Array.isArray(raw)) return [];
  const out: DouyinTopicBoard[] = [];
  for (const item of raw) {
    const row = asRecord(item);
    if (!row) continue;
    const name = asStr(row.name) ?? asStr(row.topic_name) ?? "";
    const seriesRaw = row.series ?? row.series_infos;
    if (!Array.isArray(seriesRaw)) continue;
    out.push({ name, series: orderedFrom(seriesRaw, byId) });
  }
  return out;
}

/** Newest immutable snapshot, used when an older catalog has no current lists. */
function latestSnapshotBoards(dir: string, byId: Map<string, DouyinSeries>): { suggestion: DouyinSeries[]; topics: DouyinTopicBoard[] } | null {
  const snapDir = path.join(dir, "snapshots");
  if (!existsSync(snapDir)) return null;
  let newest: string | null = null;
  for (const name of readdirSync(snapDir)) {
    if (!SNAPSHOT_NAME.test(name)) continue;
    if (newest == null || name > newest) newest = name;
  }
  if (!newest) return null;
  try {
    const data = asRecord(JSON.parse(readFileSync(path.join(snapDir, newest), "utf8")) as unknown);
    if (!data) return null;
    return { suggestion: orderedFrom(data.suggestion, byId), topics: topicsFrom(data.topics, byId) };
  } catch {
    return null;
  }
}

/**
 * Suggestion order and topic cards are the lists the guest job stored.
 * Missing keys fall back to the newest snapshot. They are never rebuilt by subtracting hot or new.
 */
function currentBoards(catalog: Record<string, unknown>, dir: string, byId: Map<string, DouyinSeries>): { suggestion: DouyinSeries[]; topics: DouyinTopicBoard[] } {
  const hasSuggestion = Array.isArray(catalog.suggestion);
  const hasTopics = Array.isArray(catalog.topics);
  const snap = hasSuggestion && hasTopics ? null : latestSnapshotBoards(dir, byId);
  return {
    suggestion: hasSuggestion ? orderedFrom(catalog.suggestion, byId) : (snap?.suggestion ?? []),
    topics: hasTopics ? topicsFrom(catalog.topics, byId) : (snap?.topics ?? []),
  };
}

export function douyinTrendPoints(series: DouyinSeries): Array<{ date: string; heat?: number; fav?: number; ranks?: Record<string, number> }> {
  const points = [];
  for (const point of series.history ?? []) {
    const ranks: Record<string, number> = {};
    if (point.hot_rank != null) ranks.hot = point.hot_rank;
    if (point.new_rank != null) ranks.newest = point.new_rank;
    const row: { date: string; heat?: number; fav?: number; ranks?: Record<string, number> } = { date: point.at };
    if (point.hot_value != null) row.heat = point.hot_value;
    if (point.collect_vv != null) row.fav = point.collect_vv;
    if (Object.keys(ranks).length) row.ranks = ranks;
    if (row.heat == null && row.fav == null && !row.ranks) continue;
    points.push(row);
  }
  return points;
}

export async function loadDouyinSnapshot(): Promise<DouyinLoad> {
  if (!injected) {
    const dir = douyinDataDir();
    const catalogPath = path.join(dir, "catalog.json");
    if (existsSync(catalogPath)) {
      const mtime = statSync(catalogPath).mtimeMs;
      if (fileCache && fileCache.mtime === mtime) return fileCache.result;
      const stored = readDouyinStore(dir);
      if (stored) {
        fileCache = { mtime, result: stored };
        return stored;
      }
    }
  }
  const now = Date.now();
  if (cache && now - cache.at < TTL_MS) return cache.result;
  const fetchedAt = new Date().toISOString();
  const get = injected ?? defaultGet;
  try {
    const [hot, newest, suggestion, topic] = await Promise.all([
      get(DOUYIN_HOT_URL),
      get(DOUYIN_NEW_URL),
      get(DOUYIN_SUGGESTION_URL),
      get(DOUYIN_TOPIC_URL),
    ]);
    if ([hot, newest, suggestion, topic].some((item) => item.status !== 200)) {
      const result: DouyinLoad = { ok: false, reason: "upstream_unavailable", message: "抖音短剧榜游客接口没有返回榜单", fetchedAt, sourceUrl: DOUYIN_SOURCE_URL };
      if (cache?.result.ok) return cache.result;
      cache = { at: now, result };
      return result;
    }
    const data = buildDouyinSnapshot({
      hotBody: hot.body,
      newBody: newest.body,
      suggestionBody: suggestion.body,
      topicBody: topic.body,
    });
    if (!data) {
      const result: DouyinLoad = { ok: false, reason: "invalid", message: "抖音短剧榜返回的内容缺少榜单字段", fetchedAt, sourceUrl: DOUYIN_SOURCE_URL };
      if (cache?.result.ok) return cache.result;
      cache = { at: now, result };
      return result;
    }
    const result: DouyinLoad = { ok: true, fetchedAt, sourceUrl: DOUYIN_SOURCE_URL, data };
    cache = { at: now, result };
    return result;
  } catch (error) {
    const result: DouyinLoad = {
      ok: false,
      reason: "upstream_unavailable",
      message: error instanceof Error ? error.message.slice(0, 200) : "无法读取抖音短剧榜",
      fetchedAt,
      sourceUrl: DOUYIN_SOURCE_URL,
    };
    if (cache?.result.ok) return cache.result;
    cache = { at: now, result };
    return result;
  }
}

export function douyinById(snapshot: DouyinSnapshot, id: string): DouyinSeries | null {
  return snapshot.library.find((item) => item.id === id) ?? null;
}
