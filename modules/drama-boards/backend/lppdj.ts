// 绿泡泡短剧：读取 lidod.com 公开 JSON。打开页面时拉取并短缓存，不写入已有榜单快照，也不进定时任务。
// 分榜：热榜 popularType=9（日/周/月 × 全部/真人/AI），以及总榜 3、新剧榜 4、口碑榜 6、热搜榜 7、漫剧榜 8。
// 每种取文件里已采集的最新一期第 1–30 名。剧库是 catalog 的全部剧目。
// 空字符串和 0 都不当成热度。榜期有热度原文就用本期热度；榜期为空时用 catalog 的绿泡泡最高热度，标成历史最高热度。没有 https 海报就不给海报。
import { guardedFetch } from "@aihot/backend/lib/http-fetch";

export const LPP_ORIGIN = "https://www.lidod.com/lppdj";
export const LPP_BOARD_URL = `${LPP_ORIGIN}/board_daily.json`;
export const LPP_CATALOG_URL = `${LPP_ORIGIN}/catalog.json`;
export const LPP_TAG_URL = `${LPP_ORIGIN}/tag_daily.json`;
export const LPP_SOURCE_URL = LPP_BOARD_URL;

const SUCCESS_TTL_MS = 15 * 60 * 1000;
const ERROR_TTL_MS = 60 * 1000;
const PAGE_SIZE = 40;

export const LPP_CYCLES = [
  { id: "day", label: "日榜" },
  { id: "week", label: "周榜" },
  { id: "month", label: "月榜" },
] as const;

export const LPP_CATEGORIES = [
  { id: "0", label: "全部" },
  { id: "1", label: "真人" },
  { id: "2", label: "AI" },
] as const;

/** 页面上的分榜顺序。只有热榜再分日/周/月和全部/真人/AI。 */
export const LPP_LISTS = [
  { id: "hot", popularType: "9", label: "热榜" },
  { id: "reputation", popularType: "6", label: "口碑榜" },
  { id: "comic", popularType: "8", label: "漫剧榜" },
  { id: "overall", popularType: "3", label: "总榜" },
  { id: "newest", popularType: "4", label: "新剧榜" },
  { id: "search", popularType: "7", label: "热搜榜" },
] as const;

export type LppCycle = (typeof LPP_CYCLES)[number]["id"];
export type LppCategory = (typeof LPP_CATEGORIES)[number]["id"];
export type LppListId = (typeof LPP_LISTS)[number]["id"];

export type LppDrama = {
  playletId: string;
  id: string;
  title: string;
  synopsis: string | null;
  episodes: number | null;
  tags: string[];
  genres: string[];
  theater: string | null;
  cover: string | null;
  peakHeat: string | null;
  onlineAt: string | null;
  sourceName: string | null;
  bestRankText: string | null;
};

export type LppRank = {
  playletId: string;
  id: string;
  title: string;
  rank: number;
  heatText: string | null;
  period: string;
  board: LppListId;
  cycle: LppCycle | null;
  category: LppCategory | null;
  tags: string[];
  theater: string | null;
};

export type LppTagStat = {
  board: LppListId;
  period: string;
  name: string;
  count: number;
  share: string | null;
};

export type LppSnapshot = {
  fetchedAt: string;
  sourceUrl: string;
  dramas: LppDrama[];
  ranks: LppRank[];
  tags: LppTagStat[];
};

export type LppLoad =
  | { ok: true; fetchedAt: string; sourceUrl: string; data: LppSnapshot }
  | { ok: false; reason: "upstream_unavailable" | "invalid"; message: string; fetchedAt: string; sourceUrl: string };

export type JsonGetter = (url: string) => Promise<{ status: number; body: string }>;

const ZERO_TEXT = /^(?:0+(?:\.0+)?|0(?:\.0+)?[万亿])$/;

let injected: JsonGetter | null = null;
let cache: { at: number; result: LppLoad } | null = null;

export function setLppdjGetter(getter: JsonGetter | null): void {
  injected = getter;
  cache = null;
}

export function clearLppdjCache(): void {
  cache = null;
}

export function lppPublicId(playletId: string): string {
  return `lp.${playletId}`;
}

export function parseLppId(id: string): string | null {
  if (!id.startsWith("lp.")) return null;
  const playletId = id.slice(3);
  return /^\d{1,20}$/.test(playletId) ? playletId : null;
}

export function parseLppCycle(value: string): LppCycle | null {
  return LPP_CYCLES.some((item) => item.id === value) ? value as LppCycle : null;
}

export function parseLppCategory(value: string): LppCategory | null {
  return LPP_CATEGORIES.some((item) => item.id === value) ? value as LppCategory : null;
}

export function parseLppList(value: string): LppListId | null {
  return LPP_LISTS.some((item) => item.id === value) ? value as LppListId : null;
}

export function lppBoardHref(list: LppListId = "hot", cycle: LppCycle = "day", category: LppCategory = "0"): string {
  const query = new URLSearchParams();
  if (list !== "hot") query.set("list", list);
  if (list === "hot" && cycle !== "day") query.set("cycle", cycle);
  if (list === "hot" && category !== "0") query.set("cat", category);
  const text = query.toString();
  return text ? `/boards/lists/lppdj?${text}` : "/boards/lists/lppdj";
}

export function lppComboLabel(cycle: LppCycle, category: LppCategory): string {
  const cycleLabel = LPP_CYCLES.find((item) => item.id === cycle)?.label ?? cycle;
  const categoryLabel = LPP_CATEGORIES.find((item) => item.id === category)?.label ?? category;
  return `${cycleLabel} · ${categoryLabel}`;
}

function cell(row: Record<string, unknown>, key: string): string | null {
  const value = row[key];
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return text ? text : null;
}

function provided(value: string | null): string | null {
  if (!value || ZERO_TEXT.test(value)) return null;
  return value;
}

/** Pure integer strings use the same 万/亿 display as the other libraries. Text such as “2.9亿” stays as written. */
function displayCount(value: string | null): string | null {
  const text = provided(value);
  if (!text) return null;
  if (!/^\d+$/.test(text)) return text;
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 100_000_000) return `${trimCount(n / 100_000_000, 2)}亿`;
  if (n >= 10_000) return `${trimCount(n / 10_000, 1)}万`;
  return String(n);
}

function trimCount(n: number, digits: number): string {
  return n.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
}

function splitLabels(value: string | null): string[] {
  if (!value) return [];
  const out: string[] = [];
  for (const part of value.split(/[、,，]/)) {
    const text = part.trim();
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

function positiveInt(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n > 0 ? n : null;
}

function rankNumber(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n >= 1 && n <= 30 ? n : null;
}

export function httpsPoster(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (/\.(?:mp4|m3u8|m4s|ts)(?:$|\?)/i.test(url.pathname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function asRows(payload: unknown, dataset: string): Record<string, unknown>[] | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  if (record.dataset !== dataset || !Array.isArray(record.data)) return null;
  if (typeof record.total !== "number" || record.data.length !== record.total) return null;
  return record.data.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object" && !Array.isArray(row));
}

function parseFilter(value: string | null): { popularType: string; rankType: string; filterType: string } | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const row = parsed as Record<string, unknown>;
    return {
      popularType: row.popularType == null ? "" : String(row.popularType),
      rankType: row.rankType == null || row.rankType === "" || row.rankType === "None" ? "" : String(row.rankType),
      filterType: row.filterType == null || row.filterType === "" || row.filterType === "None" ? "" : String(row.filterType),
    };
  } catch {
    return null;
  }
}

function dramaFromRow(row: Record<string, unknown>): LppDrama | null {
  const playletId = cell(row, "playletId");
  const title = cell(row, "剧名");
  if (!playletId || !/^\d{1,20}$/.test(playletId) || !title) return null;
  const genres = splitLabels(cell(row, "题材"));
  const tags = [...genres];
  for (const tag of splitLabels(cell(row, "标签"))) if (!tags.includes(tag)) tags.push(tag);
  return {
    playletId,
    id: lppPublicId(playletId),
    title,
    synopsis: cell(row, "简介"),
    episodes: positiveInt(cell(row, "集数")),
    tags,
    genres,
    theater: cell(row, "剧场"),
    cover: httpsPoster(cell(row, "海报线上地址")) ?? httpsPoster(cell(row, "封面")),
    peakHeat: displayCount(cell(row, "绿泡泡最高热度")),
    onlineAt: cell(row, "绿泡泡上线时间"),
    sourceName: cell(row, "绿泡泡来源"),
    bestRankText: provided(cell(row, "绿泡泡热播榜最高排名")),
  };
}

function shareText(value: string | null): string | null {
  if (!value || !/^\d+(?:\.\d+)?$/.test(value)) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  const rounded = Math.round(n * 10) / 10;
  const text = Number.isInteger(rounded) ? String(Math.trunc(rounded)) : rounded.toFixed(1);
  return `${text}%`;
}

function tagStats(payload: unknown): LppTagStat[] {
  const rows = asRows(payload, "tag_daily");
  if (!rows) return [];
  const out: LppTagStat[] = [];
  for (const row of rows) {
    const filter = parseFilter(cell(row, "筛选条件"));
    const list = filter ? LPP_LISTS.find((item) => item.popularType === filter.popularType) : undefined;
    if (!filter || !list) continue;
    if (list.id === "hot" && ((filter.rankType || "day") !== "day" || (filter.filterType || "0") !== "0")) continue;
    const name = cell(row, "题材");
    const count = positiveInt(cell(row, "部数"));
    const period = cell(row, "日期");
    if (!name || count == null || !period) continue;
    out.push({ board: list.id, period, name, count, share: shareText(cell(row, "部数占比(%)")) });
  }
  return out;
}

export function buildLppSnapshot(boardPayload: unknown, catalogPayload: unknown, fetchedAt: string, tagPayload: unknown = null): LppSnapshot | null {
  const catalogRows = asRows(catalogPayload, "catalog");
  const boardRows = asRows(boardPayload, "board_daily");
  if (!catalogRows || !boardRows) return null;
  const dramas: LppDrama[] = [];
  const byPlaylet = new Map<string, LppDrama>();
  for (const row of catalogRows) {
    const drama = dramaFromRow(row);
    if (!drama || byPlaylet.has(drama.playletId)) continue;
    byPlaylet.set(drama.playletId, drama);
    dramas.push(drama);
  }
  const ranks: LppRank[] = [];
  for (const row of boardRows) {
    const filter = parseFilter(cell(row, "筛选条件"));
    const list = filter ? LPP_LISTS.find((item) => item.popularType === filter.popularType) : undefined;
    if (!filter || !list) continue;
    const cycle = list.id === "hot" ? parseLppCycle(filter.rankType || "day") : null;
    const category = list.id === "hot" ? parseLppCategory(filter.filterType || "0") : null;
    const period = cell(row, "日期");
    const playletId = cell(row, "playletId");
    const rank = rankNumber(cell(row, "排名"));
    if ((list.id === "hot" && (!cycle || !category)) || !period || !playletId || !/^\d{1,20}$/.test(playletId) || rank == null) continue;
    const drama = byPlaylet.get(playletId);
    const title = cell(row, "剧名") || drama?.title || playletId;
    const tags = splitLabels(cell(row, "题材"));
    ranks.push({
      playletId,
      id: lppPublicId(playletId),
      title,
      rank,
      heatText: provided(cell(row, "热度原文")) ?? displayCount(cell(row, "热度")),
      period,
      board: list.id,
      cycle,
      category,
      tags: tags.length ? tags : drama?.tags ?? [],
      theater: cell(row, "剧场") ?? drama?.theater ?? null,
    });
  }
  return { fetchedAt, sourceUrl: LPP_SOURCE_URL, dramas, ranks, tags: tagStats(tagPayload) };
}

export function latestPeriod(snapshot: LppSnapshot, cycle: LppCycle, category: LppCategory): string | null {
  let latest = "";
  for (const row of snapshot.ranks) {
    if (row.board === "hot" && row.cycle === cycle && row.category === category && row.period > latest) latest = row.period;
  }
  return latest || null;
}

function latestListPeriod(snapshot: LppSnapshot, list: LppListId): string | null {
  let latest = "";
  for (const row of snapshot.ranks) {
    if (row.board === list && row.period > latest) latest = row.period;
  }
  return latest || null;
}

function dramaMap(snapshot: LppSnapshot): Map<string, LppDrama> {
  return new Map(snapshot.dramas.map((drama) => [drama.playletId, drama]));
}

export function lppListPayload(snapshot: LppSnapshot, list: LppListId = "hot", cycle: LppCycle = "day", category: LppCategory = "0") {
  const chosen = LPP_LISTS.find((item) => item.id === list) ?? LPP_LISTS[0]!;
  const hot = chosen.id === "hot";
  const period = hot ? latestPeriod(snapshot, cycle, category) : latestListPeriod(snapshot, chosen.id);
  const dramas = dramaMap(snapshot);
  const rows = snapshot.ranks
    .filter((row) => row.board === chosen.id && row.period === period && (!hot || (row.cycle === cycle && row.category === category)))
    .sort((a, b) => a.rank - b.rank || a.playletId.localeCompare(b.playletId))
    .filter((row, index, list) => list.findIndex((item) => item.playletId === row.playletId) === index)
    .map((row) => {
      const drama = dramas.get(row.playletId);
      return {
        id: row.id,
        rank: row.rank,
        title: row.title,
        heatText: row.heatText ?? drama?.peakHeat ?? null,
        heatKind: row.heatText ? "period" as const : drama?.peakHeat ? "peak" as const : null,
        tags: row.tags,
        cover: drama?.cover ?? null,
        episodes: drama?.episodes ?? null,
        theater: row.theater,
      };
    });
  return {
    ok: true as const,
    platform: "lppdj" as const,
    fetchedAt: snapshot.fetchedAt,
    sourceUrl: snapshot.sourceUrl,
    date: period,
    prev_date: null,
    board: {
      id: "lppdj",
      label: "绿泡泡短剧榜",
      date: period,
      prev_date: null,
      list: chosen.id,
      listLabel: chosen.label,
      cycle: hot ? cycle : null,
      category: hot ? category : null,
      period,
      ranked: true,
      rows,
      dropped: [] as Array<{ id?: string; title: string }>,
      summary: { count: rows.length },
    },
    boardIds: [] as Array<{ id: string; label: string; count: number }>,
    empty: rows.length === 0,
  };
}

function tagsFor(snapshot: LppSnapshot, list: LppListId, period: string | null) {
  if (!period) return [];
  return snapshot.tags
    .filter((tag) => tag.board === list && tag.period === period)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN"))
    .slice(0, 5);
}

function leadRows(snapshot: LppSnapshot, list: LppListId, period: string | null) {
  if (!period) return [];
  const dramas = dramaMap(snapshot);
  return snapshot.ranks
    .filter((row) => row.board === list && row.period === period && (list !== "hot" || (row.cycle === "day" && row.category === "0")))
    .sort((a, b) => a.rank - b.rank || a.playletId.localeCompare(b.playletId))
    .filter((row, index, all) => all.findIndex((item) => item.playletId === row.playletId) === index)
    .slice(0, 5)
    .map((row) => {
      const drama = dramas.get(row.playletId);
      return {
        id: row.id,
        rank: row.rank,
        title: row.title,
        cover: drama?.cover ?? null,
        tags: row.tags.slice(0, 3),
        heatText: row.heatText ?? drama?.peakHeat ?? null,
        heatKind: row.heatText ? "period" as const : drama?.peakHeat ? "peak" as const : null,
      };
    });
}

export function lppOverviewPayload(snapshot: LppSnapshot) {
  const boards = LPP_LISTS.map((item) => {
    const period = item.id === "hot" ? latestPeriod(snapshot, "day", "0") : latestListPeriod(snapshot, item.id);
    const lead = leadRows(snapshot, item.id, period);
    const tags = tagsFor(snapshot, item.id, period);
    const leader = lead.find((row) => row.rank === 1) ?? null;
    const tagLine = tags.slice(0, 3).map((tag) => tag.share ? `${tag.name} ${tag.count} 部（${tag.share}）` : `${tag.name} ${tag.count} 部`).join("、");
    const text = [
      leader ? `榜首《${leader.title}》。` : "这一期没有第 1 名。",
      tagLine ? `较多题材：${tagLine}。` : "题材统计里没有可展示的部数。",
    ].join("");
    return {
      id: item.id,
      label: item.id === "hot" ? "热榜 · 日榜 · 全部" : item.label,
      shortLabel: item.label,
      date: period,
      href: lppBoardHref(item.id),
      count: snapshot.ranks.filter((row) => row.board === item.id && row.period === period && (item.id !== "hot" || (row.cycle === "day" && row.category === "0"))).length,
      lead,
      tags: tags.map((tag) => ({ name: tag.name, count: tag.count, share: tag.share })),
      highlight: text,
      leaderId: leader?.id ?? null,
      cover: leader?.cover ?? null,
    };
  });
  return {
    ok: true as const,
    platform: "lppdj" as const,
    fetchedAt: snapshot.fetchedAt,
    sourceUrl: snapshot.sourceUrl,
    boards,
  };
}

export function lppLibraryPayload(snapshot: LppSnapshot, q: string, category: string, page: number) {
  const counts = new Map<string, number>();
  for (const drama of snapshot.dramas) {
    for (const genre of drama.genres) counts.set(genre, (counts.get(genre) ?? 0) + 1);
  }
  const categories = [...counts.keys()];
  const selected = categories.includes(category) ? category : "";
  let items = snapshot.dramas;
  if (selected) items = items.filter((drama) => drama.genres.includes(selected));
  const query = q.trim();
  if (query) {
    items = items.filter((drama) => drama.title.includes(query) || drama.playletId.includes(query) || drama.tags.some((tag) => tag.includes(query)) || (drama.theater ?? "").includes(query));
  }
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE) || 1);
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * PAGE_SIZE;
  return {
    ok: true as const,
    platform: "lppdj" as const,
    fetchedAt: snapshot.fetchedAt,
    sourceUrl: snapshot.sourceUrl,
    q: query,
    category: selected,
    categories: categories.map((name) => ({ name, count: counts.get(name) ?? 0 })),
    page: current,
    size: PAGE_SIZE,
    total: items.length,
    pages,
    items: items.slice(start, start + PAGE_SIZE).map((drama) => ({
      id: drama.id,
      title: drama.title,
      tags: drama.tags,
      cover: drama.cover,
      heatText: drama.peakHeat,
      episodes: drama.episodes,
      externalId: drama.playletId,
    })),
  };
}

function listedHeat(row: LppRank | undefined, peak: string | null): { heatText: string | null; heatKind: "period" | "peak" | null } {
  if (!row) return { heatText: null, heatKind: null };
  if (row.heatText) return { heatText: row.heatText, heatKind: "period" };
  if (peak) return { heatText: peak, heatKind: "peak" };
  return { heatText: null, heatKind: null };
}

function placements(snapshot: LppSnapshot, playletId: string) {
  const peak = dramaMap(snapshot).get(playletId)?.peakHeat ?? null;
  const hot = LPP_CYCLES.flatMap((cycle) => LPP_CATEGORIES.map((category) => {
    const period = latestPeriod(snapshot, cycle.id, category.id);
    const row = period
      ? snapshot.ranks.find((item) => item.playletId === playletId && item.board === "hot" && item.cycle === cycle.id && item.category === category.id && item.period === period)
      : undefined;
    return {
      label: `热榜 · ${lppComboLabel(cycle.id, category.id)}`,
      period,
      rank: row?.rank ?? null,
      ...listedHeat(row, peak),
      href: lppBoardHref("hot", cycle.id, category.id),
    };
  }));
  const others = LPP_LISTS.filter((item) => item.id !== "hot").map((item) => {
    const period = latestListPeriod(snapshot, item.id);
    const row = period
      ? snapshot.ranks.find((rank) => rank.playletId === playletId && rank.board === item.id && rank.period === period)
      : undefined;
    return {
      label: item.label,
      period,
      rank: row?.rank ?? null,
      ...listedHeat(row, peak),
      href: lppBoardHref(item.id),
    };
  });
  return [...hot, ...others];
}

export function lppDramaPayload(snapshot: LppSnapshot, playletId: string) {
  const drama = dramaMap(snapshot).get(playletId);
  if (!drama) return null;
  const chart = placements(snapshot, playletId);
  const listed = chart.filter((row) => row.rank != null);
  const bits: string[] = [];
  if (drama.episodes != null) bits.push(`${drama.episodes} 集`);
  if (drama.onlineAt && /^\d{4}-\d{2}-\d{2}/.test(drama.onlineAt)) bits.push(`${drama.onlineAt.slice(0, 10)} 上线`);
  const profile: string[] = [];
  if (bits.length) profile.push(`${bits.join("，")}。`);
  profile.push("当期平台绿泡泡。");
  if (listed.length) {
    const shown = listed.slice(0, 3).map((row) => `${row.label}第 ${row.rank} 名`);
    const extra = listed.length - 3;
    profile.push(extra > 0 ? `${shown.join("，")}，另有 ${extra} 个分榜见下方榜单记录。` : `${shown.join("，")}。`);
  } else profile.push("当期热榜没有这部剧的名次。");
  const related = snapshot.dramas
    .filter((other) => other.playletId !== drama.playletId && other.genres.some((genre) => drama.genres.includes(genre)))
    .slice(0, 6)
    .map((other) => ({ id: other.id, title: other.title, reason: "tag" as const, poster: other.cover }));
  const day = latestPeriod(snapshot, "day", "0");
  const fields = [
    drama.peakHeat ? { label: "历史最高热度", value: drama.peakHeat } : null,
    drama.episodes != null ? { label: "集数", value: String(drama.episodes) } : null,
    drama.onlineAt ? { label: "上线时间", value: drama.onlineAt } : null,
    drama.bestRankText ? { label: "最高排名", value: /^\d+$/.test(drama.bestRankText) ? `第 ${drama.bestRankText} 名` : drama.bestRankText } : null,
  ].filter((row): row is { label: string; value: string } => row != null);
  return {
    id: drama.id,
    title: drama.title,
    url: null,
    watch_url: null,
    kind: null,
    meta: {
      tags: drama.tags,
      synopsis: drama.synopsis,
      cover: drama.cover,
      episodes: drama.episodes,
      first_visible: drama.onlineAt && /^\d{4}-\d{2}-\d{2}/.test(drama.onlineAt) ? drama.onlineAt.slice(0, 10) : null,
      last_seen: day,
    },
    best_ranks: {},
    ranks: {},
    metrics: { heat: null, fav: null, like: null, rating: null },
    latest: {},
    points: [],
    credits: [],
    related,
    platform: "lppdj" as const,
    date: day,
    fields,
    chart,
    profileText: profile.join(""),
    movementText: "每种组合只采用文件里已采集的最新一期，没有上一期名次，不推算涨幅。",
    externalId: drama.playletId,
    theater: drama.theater,
    sourceName: drama.sourceName,
    peakHeat: drama.peakHeat,
  };
}

export function lppAboutPlatform(result: LppLoad) {
  if (!result.ok) {
    return {
      id: "lppdj",
      name: "绿泡泡",
      source: "读取 lidod.com 公开的 board_daily.json 与 catalog.json。",
      coverage: "暂时没有读到绿泡泡数据，覆盖范围不补。",
      metrics: "名次、热度和海报只展示文件里已有的值。空值不写成 0。",
      latestDate: null,
      fetchedAt: result.fetchedAt,
      tracked: null,
    };
  }
  const day = latestPeriod(result.data, "day", "0");
  return {
    id: "lppdj",
    name: "绿泡泡",
    source: "读取 lidod.com 公开的 board_daily.json 与 catalog.json。打开页面时拉取，不写入已有榜单快照，也不改定时任务。",
    coverage: `剧库 ${result.data.dramas.length} 部。分榜有热榜、口碑榜、漫剧榜、总榜、新剧榜、热搜榜。热榜再分日榜、周榜、月榜和全部、真人、AI。每种取已采集的最新一期第 1–30 名。`,
    metrics: "热榜有本期热度原文时展示本期热度。口碑榜、漫剧榜、总榜、新剧榜、热搜榜这份文件没有本期热度，改展示 catalog 的绿泡泡最高热度，标成历史最高热度。0 和空值都不当成热度。没有 https 海报就不放海报。剧情简介用 catalog 的原文，空的就写暂无简介。",
    latestDate: day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null,
    fetchedAt: result.fetchedAt,
    tracked: null,
  };
}

async function defaultGet(url: string): Promise<{ status: number; body: string }> {
  const response = await guardedFetch(url, { timeoutMs: 20_000, maxBytes: 8 * 1024 * 1024, headers: { accept: "application/json" } });
  return { status: response.status, body: response.text() };
}

export async function loadLppdj(): Promise<LppLoad> {
  const now = Date.now();
  if (cache) {
    const ttl = cache.result.ok ? SUCCESS_TTL_MS : ERROR_TTL_MS;
    if (now - cache.at < ttl) return cache.result;
  }
  const fetchedAt = new Date().toISOString();
  const get = injected ?? defaultGet;
  try {
    const [board, catalog, tags] = await Promise.all([get(LPP_BOARD_URL), get(LPP_CATALOG_URL), get(LPP_TAG_URL)]);
    if (board.status !== 200 || catalog.status !== 200) {
      const result: LppLoad = { ok: false, reason: "upstream_unavailable", message: "绿泡泡榜单没有返回数据", fetchedAt, sourceUrl: LPP_SOURCE_URL };
      if (cache?.result.ok) return cache.result;
      cache = { at: now, result };
      return result;
    }
    let tagPayload: unknown = null;
    if (tags.status === 200) {
      try { tagPayload = JSON.parse(tags.body) as unknown; } catch { tagPayload = null; }
    }
    const data = buildLppSnapshot(JSON.parse(board.body) as unknown, JSON.parse(catalog.body) as unknown, fetchedAt, tagPayload);
    if (!data) {
      const result: LppLoad = { ok: false, reason: "invalid", message: "绿泡泡榜单的数据格式对不上", fetchedAt, sourceUrl: LPP_SOURCE_URL };
      if (cache?.result.ok) return cache.result;
      cache = { at: now, result };
      return result;
    }
    const result: LppLoad = { ok: true, fetchedAt, sourceUrl: LPP_SOURCE_URL, data };
    cache = { at: now, result };
    return result;
  } catch (error) {
    const result: LppLoad = {
      ok: false,
      reason: "upstream_unavailable",
      message: error instanceof Error ? error.message.slice(0, 200) : "无法读取绿泡泡榜单",
      fetchedAt,
      sourceUrl: LPP_SOURCE_URL,
    };
    if (cache?.result.ok) return cache.result;
    cache = { at: now, result };
    return result;
  }
}
