// Official Douyin short-drama billboard, guest GET only.
// Magic H5 public endpoints under /aweme/v1/series/: billboard, suggestion (first page), topic/cards.
// No watched/list (that needs a login), no X-Bogus / a_bogus / msToken, no novelcatch, no open-platform key.
// billboard_type distinguishes the lists. A bare `type` query is ignored by the guest API and would
// return the hot list for both calls, so the server sends billboard_type and still caps the result
// at 7 hottest and 4 newest.
import { guardedFetch, requireOk } from "@aihot/backend/lib/http-fetch";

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
};

export type DouyinSnapshot = {
  hot: DouyinSeries[];
  newest: DouyinSeries[];
  library: DouyinSeries[];
};

export type DouyinLoad =
  | { ok: true; fetchedAt: string; sourceUrl: string; data: DouyinSnapshot }
  | { ok: false; reason: "upstream_unavailable" | "invalid"; message: string; fetchedAt: string; sourceUrl: string };

let injected: DouyinGetter | null = null;
let cache: { at: number; result: DouyinLoad } | null = null;

export function setDouyinGetter(getter: DouyinGetter | null): void {
  injected = getter;
  cache = null;
}

export function clearDouyinCache(): void {
  cache = null;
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
  return { hot, newest, library: [...library.values()] };
}

async function defaultGet(url: string): Promise<{ status: number; body: string }> {
  const res = requireOk(await guardedFetch(url, {
    timeoutMs: 12_000,
    maxBytes: 3_000_000,
    headers: { accept: "application/json" },
  }), url);
  return { status: res.status, body: res.text() };
}

export async function loadDouyinSnapshot(): Promise<DouyinLoad> {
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
