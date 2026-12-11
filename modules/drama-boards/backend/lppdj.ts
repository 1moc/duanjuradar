// 绿泡泡短剧：读取 lidod.com 公开 JSON。打开页面时拉取并短缓存，不写入已有榜单快照，也不进定时任务。
// 分榜：热榜 popularType=9（日/周/月 × 全部/真人/AI），以及总榜 3、新剧榜 4、口碑榜 6、热搜榜 7、漫剧榜 8。
// 每种取文件里已采集的最新一期第 1–30 名。剧库是 catalog 的全部剧目。
// 名次变化只用 overview 里 previousPeriod 非空的分榜。previousPeriod 为空时，changes.first 不当成新上榜。
// 有上一期时，计数用 overview.changes；每一部的升降用同一分榜、同一筛选的这两期名次（上一名次减这一名次，正数是上升）。
// 空字符串和 0 都不当成热度。榜期有热度原文就用本期热度；榜期为空时用 catalog 的绿泡泡最高热度，标成历史最高热度。没有 https 海报就不给海报。
// 详情历史趋势按同一分榜、同一筛选分组，只连接已经采集到的榜期。日榜、周榜、月榜不混成一条，缺失日期不补点。本期热度为空时，不把绿泡泡最高热度画成逐日点。
import { guardedFetch } from "@aihot/backend/lib/http-fetch";

export const LPP_ORIGIN = "https://www.lidod.com/lppdj";
export const LPP_BOARD_URL = `${LPP_ORIGIN}/board_daily.json`;
export const LPP_CATALOG_URL = `${LPP_ORIGIN}/catalog.json`;
export const LPP_TAG_URL = `${LPP_ORIGIN}/tag_daily.json`;
export const LPP_DRAMA_URL = `${LPP_ORIGIN}/drama_daily.json`;
export const LPP_OVERVIEW_URL = `${LPP_ORIGIN}/overview.json`;
export const LPP_SOURCE_URL = LPP_BOARD_URL;

export const LPP_PUBLIC_FILES = [
  { name: "board_daily.json", label: "绿泡泡榜单 board_daily.json" },
  { name: "catalog.json", label: "绿泡泡剧目 catalog.json" },
  { name: "drama_daily.json", label: "绿泡泡剧目按日 drama_daily.json" },
  { name: "tag_daily.json", label: "绿泡泡题材 tag_daily.json" },
  { name: "overview.json", label: "绿泡泡总览 overview.json" },
] as const;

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

export type LppChangeCounts = {
  first: number;
  returning: number;
  dropped: number;
  up: number;
  down: number;
};

/** up/down/flat 来自相邻两期名次。first 只在源数据把回榜计为 0，或点名出现在 firstTop3 时使用。new 是上一期没有、但不能区分首次上榜和回榜。 */
export type LppMoveKind = "up" | "down" | "flat" | "first" | "returning" | "dropped" | "new";

export type LppMove = {
  playletId: string;
  kind: LppMoveKind;
  delta: number | null;
  rank: number | null;
  previousRank: number | null;
};

export type LppCompare = {
  board: LppListId;
  cycle: LppCycle | null;
  category: LppCategory | null;
  period: string;
  previousPeriod: string | null;
  changes: LppChangeCounts | null;
  moves: LppMove[];
};

export type LppSnapshot = {
  fetchedAt: string;
  sourceUrl: string;
  dramas: LppDrama[];
  ranks: LppRank[];
  tags: LppTagStat[];
  compares: LppCompare[];
};

export type LppLoad =
  | { ok: true; fetchedAt: string; sourceUrl: string; data: LppSnapshot }
  | { ok: false; reason: "upstream_unavailable" | "invalid"; message: string; fetchedAt: string; sourceUrl: string };

export type JsonGetter = (url: string) => Promise<{ status: number; body: string }>;

const ZERO_TEXT = /^(?:0+(?:\.0+)?|0(?:\.0+)?[万亿])$/;

type CachedFile = { body: string; payload: unknown };

let injected: JsonGetter | null = null;
let cache: { at: number; result: LppLoad } | null = null;
let fileCache: Map<string, CachedFile> | null = null;

export function setLppdjGetter(getter: JsonGetter | null): void {
  injected = getter;
  cache = null;
  fileCache = null;
}

export function clearLppdjCache(): void {
  cache = null;
  fileCache = null;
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

function listFromFilters(filters: Record<string, unknown>): { list: LppListId; cycle: LppCycle | null; category: LppCategory | null } | null {
  const popularType = filters.popularType == null ? "" : String(filters.popularType);
  const list = LPP_LISTS.find((item) => item.popularType === popularType);
  if (!list) return null;
  if (list.id !== "hot") return { list: list.id, cycle: null, category: null };
  const cycle = parseLppCycle(filters.rankType == null || filters.rankType === "" ? "day" : String(filters.rankType));
  const category = parseLppCategory(filters.filterType == null || filters.filterType === "" ? "0" : String(filters.filterType));
  if (!cycle || !category) return null;
  return { list: "hot", cycle, category };
}

function parseCounts(value: unknown): LppChangeCounts | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const counts = {} as LppChangeCounts;
  for (const key of ["first", "returning", "dropped", "up", "down"] as const) {
    const n = row[key];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) return null;
    counts[key] = n;
  }
  return counts;
}

function rankMap(ranks: LppRank[], list: LppListId, cycle: LppCycle | null, category: LppCategory | null, period: string): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of ranks) {
    if (row.board !== list || row.period !== period) continue;
    if (list === "hot" && (row.cycle !== cycle || row.category !== category)) continue;
    const prev = map.get(row.playletId);
    if (prev == null || row.rank < prev) map.set(row.playletId, row.rank);
  }
  return map;
}

function buildCompare(
  list: LppListId,
  cycle: LppCycle | null,
  category: LppCategory | null,
  period: string,
  previousPeriod: string | null,
  changes: LppChangeCounts | null,
  ranks: LppRank[],
  firstIds: Set<string>,
): LppCompare {
  // previousPeriod 为空时丢掉 changes。源文件会把整榜标成 first，那不是和上一期比出来的新上榜。
  if (!previousPeriod) return { board: list, cycle, category, period, previousPeriod: null, changes: null, moves: [] };
  const current = rankMap(ranks, list, cycle, category, period);
  const previous = rankMap(ranks, list, cycle, category, previousPeriod);
  const moves: LppMove[] = [];
  for (const [playletId, rank] of current) {
    const previousRank = previous.get(playletId);
    if (previousRank != null) {
      const delta = previousRank - rank;
      moves.push({ playletId, kind: delta > 0 ? "up" : delta < 0 ? "down" : "flat", delta, rank, previousRank });
    } else if (changes?.returning === 0 || firstIds.has(playletId)) {
      moves.push({ playletId, kind: "first", delta: null, rank, previousRank: null });
    } else {
      moves.push({ playletId, kind: "new", delta: null, rank, previousRank: null });
    }
  }
  for (const [playletId, previousRank] of previous) {
    if (!current.has(playletId)) moves.push({ playletId, kind: "dropped", delta: null, rank: null, previousRank });
  }
  return { board: list, cycle, category, period, previousPeriod, changes, moves };
}

function fallbackCompares(ranks: LppRank[]): LppCompare[] {
  const groups = new Map<string, LppRank[]>();
  for (const row of ranks) {
    const key = row.board === "hot" ? `hot:${row.cycle}:${row.category}` : row.board;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const out: LppCompare[] = [];
  for (const rows of groups.values()) {
    const periods = [...new Set(rows.map((row) => row.period))].sort();
    if (periods.length < 2) continue;
    const sample = rows[0]!;
    out.push(buildCompare(sample.board, sample.cycle, sample.category, periods.at(-1)!, periods.at(-2)!, null, ranks, new Set()));
  }
  return out;
}

function comparesFromOverview(ranks: LppRank[], payload: unknown): LppCompare[] | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  if (record.dataset !== "overview" || !Array.isArray(record.data)) return null;
  const out: LppCompare[] = [];
  for (const item of record.data) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const filters = row.filters;
    if (!filters || typeof filters !== "object" || Array.isArray(filters)) continue;
    const ident = listFromFilters(filters as Record<string, unknown>);
    const period = typeof row.period === "string" ? row.period.trim() : "";
    if (!ident || !period) continue;
    const previousPeriod = typeof row.previousPeriod === "string" && row.previousPeriod.trim() ? row.previousPeriod.trim() : null;
    const firstIds = new Set<string>();
    if (previousPeriod && Array.isArray(row.firstTop3)) {
      for (const entry of row.firstTop3) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const id = String((entry as { playletId?: unknown }).playletId ?? "");
        if (/^\d{1,20}$/.test(id)) firstIds.add(id);
      }
    }
    out.push(buildCompare(ident.list, ident.cycle, ident.category, period, previousPeriod, previousPeriod ? parseCounts(row.changes) : null, ranks, firstIds));
  }
  return out;
}

export function findLppCompare(snapshot: LppSnapshot, list: LppListId, cycle: LppCycle | null = null, category: LppCategory | null = null): LppCompare | null {
  return snapshot.compares.find((item) => item.board === list && item.cycle === (list === "hot" ? cycle : null) && item.category === (list === "hot" ? category : null)) ?? null;
}

export function lppCompareText(snapshot: LppSnapshot, compare: LppCompare | null): string | null {
  if (!compare) return null;
  if (!compare.previousPeriod) return "没有上一期，不写升降。";
  const counts = compare.changes ?? countsFromMoves(compare.moves);
  const names = droppedNames(snapshot, compare);
  const dropped = names.length ? `落榜 ${counts.dropped}（${names.map((name) => `《${name}》`).join("、")}）` : `落榜 ${counts.dropped}`;
  const fresh = compare.changes ? `首次上榜 ${counts.first}、回榜 ${counts.returning}` : `上一期没有的 ${counts.first + counts.returning}`;
  return `对比 ${compare.previousPeriod}：上升 ${counts.up}、下降 ${counts.down}、${fresh}、${dropped}。`;
}

function countsFromMoves(moves: LppMove[]): LppChangeCounts {
  const counts: LppChangeCounts = { first: 0, returning: 0, dropped: 0, up: 0, down: 0 };
  for (const move of moves) {
    if (move.kind === "up") counts.up += 1;
    else if (move.kind === "down") counts.down += 1;
    else if (move.kind === "first" || move.kind === "new") counts.first += 1;
    else if (move.kind === "returning") counts.returning += 1;
    else if (move.kind === "dropped") counts.dropped += 1;
  }
  return counts;
}

function droppedNames(snapshot: LppSnapshot, compare: LppCompare): string[] {
  if (!compare.previousPeriod || !compare.changes) return [];
  const dropped = compare.moves.filter((move) => move.kind === "dropped");
  if (dropped.length !== compare.changes.dropped || dropped.length === 0 || dropped.length > 3) return [];
  const names = dropped.flatMap((move) => {
    const row = snapshot.ranks.find((rank) => rank.playletId === move.playletId && rank.board === compare.board && rank.period === compare.previousPeriod && rank.cycle === compare.cycle && rank.category === compare.category);
    return row ? [row.title] : [];
  });
  return names.length === dropped.length ? names : [];
}

export function lppMoveSentence(move: LppMove | null, previousPeriod: string | null): string | null {
  if (!move || !previousPeriod) return null;
  if (move.kind === "up" && move.delta != null) return `较 ${previousPeriod} 上升 ${move.delta} 位`;
  if (move.kind === "down" && move.delta != null) return `较 ${previousPeriod} 下降 ${Math.abs(move.delta)} 位`;
  if (move.kind === "flat") return `较 ${previousPeriod} 持平`;
  if (move.kind === "first") return `对比 ${previousPeriod} 首次上榜`;
  if (move.kind === "returning") return `对比 ${previousPeriod} 回榜`;
  if (move.kind === "new") return `${previousPeriod} 没有这部剧`;
  if (move.kind === "dropped" && move.previousRank != null) return `较 ${previousPeriod} 落榜，上期第 ${move.previousRank} 名`;
  return null;
}

export function buildLppSnapshot(boardPayload: unknown, catalogPayload: unknown, fetchedAt: string, tagPayload: unknown = null, overviewPayload: unknown = null): LppSnapshot | null {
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
  const fromOverview = overviewPayload == null ? null : comparesFromOverview(ranks, overviewPayload);
  return { fetchedAt, sourceUrl: LPP_SOURCE_URL, dramas, ranks, tags: tagStats(tagPayload), compares: fromOverview ?? fallbackCompares(ranks) };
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

function leadRows(snapshot: LppSnapshot, list: LppListId, period: string | null, compare: LppCompare | null) {
  if (!period) return [];
  const dramas = dramaMap(snapshot);
  const comparable = compare?.previousPeriod && compare.period === period ? compare : null;
  return snapshot.ranks
    .filter((row) => row.board === list && row.period === period && (list !== "hot" || (row.cycle === "day" && row.category === "0")))
    .sort((a, b) => a.rank - b.rank || a.playletId.localeCompare(b.playletId))
    .filter((row, index, all) => all.findIndex((item) => item.playletId === row.playletId) === index)
    .slice(0, 5)
    .map((row) => {
      const drama = dramas.get(row.playletId);
      const move = comparable?.moves.find((item) => item.playletId === row.playletId && item.kind !== "dropped") ?? null;
      return {
        id: row.id,
        rank: row.rank,
        title: row.title,
        cover: drama?.cover ?? null,
        tags: row.tags.slice(0, 3),
        heatText: row.heatText ?? drama?.peakHeat ?? null,
        heatKind: row.heatText ? "period" as const : drama?.peakHeat ? "peak" as const : null,
        move: move?.kind ?? null,
        delta: move?.delta ?? null,
        moveText: lppMoveSentence(move, comparable?.previousPeriod ?? null),
      };
    });
}

export function lppOverviewPayload(snapshot: LppSnapshot) {
  const boards = LPP_LISTS.map((item) => {
    const period = item.id === "hot" ? latestPeriod(snapshot, "day", "0") : latestListPeriod(snapshot, item.id);
    const compare = findLppCompare(snapshot, item.id, "day", "0");
    const aligned = compare && compare.period === period ? compare : null;
    const lead = leadRows(snapshot, item.id, period, aligned);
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
      previousPeriod: aligned?.previousPeriod ?? null,
      compareText: lppCompareText(snapshot, aligned),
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

function placement(
  snapshot: LppSnapshot,
  playletId: string,
  peak: string | null,
  list: LppListId,
  cycle: LppCycle | null,
  category: LppCategory | null,
  label: string,
  href: string,
) {
  const compare = findLppCompare(snapshot, list, cycle, category);
  const period = list === "hot" && cycle && category ? latestPeriod(snapshot, cycle, category) : latestListPeriod(snapshot, list);
  const aligned = compare && compare.period === period ? compare : null;
  const row = period
    ? snapshot.ranks.find((item) => item.playletId === playletId && item.board === list && item.period === period && item.cycle === cycle && item.category === category)
    : undefined;
  const move = aligned?.moves.find((item) => item.playletId === playletId) ?? null;
  return {
    label,
    period,
    previousPeriod: aligned?.previousPeriod ?? null,
    rank: row?.rank ?? null,
    previousRank: move?.previousRank ?? null,
    move: move?.kind ?? null,
    delta: move?.delta ?? null,
    moveText: lppMoveSentence(move, aligned?.previousPeriod ?? null),
    ...listedHeat(row, peak),
    href,
  };
}

function placements(snapshot: LppSnapshot, playletId: string) {
  const peak = dramaMap(snapshot).get(playletId)?.peakHeat ?? null;
  const hot = LPP_CYCLES.flatMap((cycle) => LPP_CATEGORIES.map((category) => placement(
    snapshot,
    playletId,
    peak,
    "hot",
    cycle.id,
    category.id,
    `热榜 · ${lppComboLabel(cycle.id, category.id)}`,
    lppBoardHref("hot", cycle.id, category.id),
  )));
  const others = LPP_LISTS.filter((item) => item.id !== "hot").map((item) => placement(
    snapshot,
    playletId,
    peak,
    item.id,
    null,
    null,
    item.label,
    lppBoardHref(item.id),
  ));
  return [...hot, ...others];
}

export type LppTrendPoint = {
  period: string;
  rank: number;
  heat: number | null;
  heatText: string | null;
};

export type LppTrendSeries = {
  id: string;
  label: string;
  points: LppTrendPoint[];
};

/** 本期热度原文里的数字。0、空值和无法识别的文本都不是热度。历史最高热度不进这里。 */
function heatAmount(text: string | null): number | null {
  if (!text) return null;
  if (/^\d+$/.test(text)) {
    const n = Number(text);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  const match = /^(\d+(?:\.\d+)?)(万|亿)$/.exec(text);
  if (!match) return null;
  const n = Number(match[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * (match[2] === "亿" ? 100_000_000 : 10_000));
}

function seriesLabel(row: LppRank): string {
  if (row.board === "hot" && row.cycle && row.category) return `热榜 · ${lppComboLabel(row.cycle, row.category)}`;
  return LPP_LISTS.find((item) => item.id === row.board)?.label ?? row.board;
}

function seriesId(row: LppRank): string {
  return row.board === "hot" ? `hot:${row.cycle}:${row.category}` : row.board;
}

/** 一部剧已采集的榜期。同一分榜、同一筛选各成一条；点按榜期排序，不补缺失日期。 */
export function lppTrendSeries(snapshot: LppSnapshot, playletId: string): LppTrendSeries[] {
  const groups = new Map<string, LppRank[]>();
  for (const row of snapshot.ranks) {
    if (row.playletId !== playletId) continue;
    const id = seriesId(row);
    const list = groups.get(id) ?? [];
    list.push(row);
    groups.set(id, list);
  }
  const order = [
    ...LPP_CYCLES.flatMap((cycle) => LPP_CATEGORIES.map((category) => `hot:${cycle.id}:${category.id}`)),
    ...LPP_LISTS.filter((item) => item.id !== "hot").map((item) => item.id),
  ];
  const series: LppTrendSeries[] = [];
  for (const [id, rows] of groups) {
    const byPeriod = new Map<string, LppRank>();
    for (const row of rows) {
      const prev = byPeriod.get(row.period);
      if (!prev || row.rank < prev.rank) byPeriod.set(row.period, row);
    }
    const points = [...byPeriod.values()]
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((row) => ({
        period: row.period,
        rank: row.rank,
        heatText: row.heatText,
        heat: heatAmount(row.heatText),
      }));
    const sample = [...byPeriod.values()][0];
    if (!sample || points.length === 0) continue;
    series.push({ id, label: seriesLabel(sample), points });
  }
  series.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return series;
}

function movementParagraph(chart: ReturnType<typeof placements>): string {
  const lines = chart.flatMap((row) => {
    if (!row.moveText || !row.previousPeriod) return [];
    if (row.move === "dropped") return [`${row.label}${row.moveText}。`];
    if (row.move === "up" || row.move === "down") {
      return [`${row.label} ${row.period} 第 ${row.rank} 名，上一期第 ${row.previousRank} 名，${row.moveText}。`];
    }
    if (row.move === "flat") return [`${row.label} ${row.period} 第 ${row.rank} 名，${row.moveText}。`];
    return [`${row.label} ${row.period} 第 ${row.rank} 名，${row.moveText}。`];
  });
  const silent = chart.filter((row) => row.rank != null && !row.previousPeriod);
  const parts: string[] = [];
  if (lines.length) {
    parts.push(lines.slice(0, 3).join(""));
    if (lines.length > 3) parts.push(`另有 ${lines.length - 3} 条见榜单记录。`);
  }
  if (silent.length) {
    const labels = silent.slice(0, 4).map((row) => row.label).join("、");
    const more = silent.length > 4 ? `等 ${silent.length} 个分榜` : "";
    parts.push(`${labels}${more}，没有上一期，不写升降，也不推算。`);
  }
  if (!parts.length) return "这部剧在已采集的分榜里没有可比较的名次。没有上一期的组合不写升降，也不推算。";
  return parts.join("");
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
    movementText: movementParagraph(chart),
    trendNote: "历史趋势只连接同一分榜、同一筛选条件里已经采集到的榜期，日榜、周榜、月榜不混成一条。缺失的日期不补点，也不推算；只有一期时仍显示这一期。有本期热度的用本期热度，0 和空值不算热度。本期热度为空时，历史最高热度不画成逐日点，这种分榜画已采集的名次。名次变化仍只比较有上一期的相邻两期；没有上一期的组合不补过去的点，也不推算。",
    trends: lppTrendSeries(snapshot, playletId),
    externalId: drama.playletId,
    theater: drama.theater,
    sourceName: drama.sourceName,
    peakHeat: drama.peakHeat,
  };
}

function hotCycleFact(snapshot: LppSnapshot, cycle: LppCycle): string | null {
  const rows = LPP_CATEGORIES.flatMap((category) => {
    const compare = findLppCompare(snapshot, "hot", cycle, category.id);
    return compare ? [{ category: category.label, compare }] : [];
  });
  if (rows.length !== LPP_CATEGORIES.length) return null;
  const period = rows[0]!.compare.period;
  const previous = rows[0]!.compare.previousPeriod;
  if (!rows.every((row) => row.compare.period === period && row.compare.previousPeriod === previous)) return null;
  const cycleLabel = LPP_CYCLES.find((item) => item.id === cycle)?.label ?? cycle;
  return previous
    ? `热榜${cycleLabel}（全部、真人、AI）最新 ${period}，上一期 ${previous}`
    : `热榜${cycleLabel}（全部、真人、AI）只有 ${period}，没有上一期，不写升降`;
}

function lppSnapshotFact(snapshot: LppSnapshot): string {
  const hot = LPP_CYCLES.map((cycle) => hotCycleFact(snapshot, cycle.id)).filter((line): line is string => !!line);
  const groups = new Map<string, string[]>();
  for (const item of LPP_LISTS) {
    if (item.id === "hot") continue;
    const compare = findLppCompare(snapshot, item.id);
    if (!compare) continue;
    const key = compare.previousPeriod ? `${compare.period}，上一期 ${compare.previousPeriod}` : `${compare.period}，没有上一期，不写升降`;
    const names = groups.get(key) ?? [];
    names.push(item.label);
    groups.set(key, names);
  }
  const rest = [...groups.entries()].map(([key, names]) => `${names.join("、")} ${key}`);
  const lines = [...hot, ...rest];
  return lines.length ? `各分榜榜期不同。${lines.join("。")}。` : "暂时没有读到分榜榜期，不写一个统一的快照日。";
}

export function lppAboutPlatform(result: LppLoad) {
  if (!result.ok) {
    return {
      id: "lppdj",
      name: "绿泡泡",
      source: "读取 lidod.com 公开的 board_daily.json、catalog.json、tag_daily.json、drama_daily.json 与 overview.json。",
      coverage: "暂时没有读到绿泡泡数据，覆盖范围不补。",
      metrics: "名次、热度和海报只展示文件里已有的值。空值不写成 0。没有上一期就不写升降。",
      latestDate: null,
      snapshot: "最近成功快照：未公布",
      fetchedAt: result.fetchedAt,
      tracked: null,
    };
  }
  return {
    id: "lppdj",
    name: "绿泡泡",
    source: "读取 lidod.com 公开的 board_daily.json、catalog.json、tag_daily.json、drama_daily.json 与 overview.json。打开页面时拉取，不写入已有榜单快照，也不改定时任务。",
    coverage: `剧库 ${result.data.dramas.length} 部。分榜有热榜、口碑榜、漫剧榜、总榜、新剧榜、热搜榜。热榜再分日榜、周榜、月榜和全部、真人、AI。每种取已采集的最新一期第 1–30 名。`,
    metrics: "热榜有本期热度原文时展示本期热度。口碑榜、漫剧榜、总榜、新剧榜、热搜榜这份文件没有本期热度，改展示 catalog 的绿泡泡最高热度，标成历史最高热度。0 和空值都不当成热度。没有 https 海报就不放海报。剧情简介用 catalog 的原文，空的就写暂无简介。有上一期的分榜展示名次变化，并写明比较的两个榜期；没有上一期的不写升降，也不推算。",
    latestDate: null,
    snapshot: lppSnapshotFact(result.data),
    fetchedAt: result.fetchedAt,
    tracked: null,
  };
}

function periodsOf(payload: unknown): string[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  const periods = new Set<string>();
  for (const row of data) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const record = row as Record<string, unknown>;
    const value = record["日期"] ?? record.period;
    if (typeof value === "string" && value.trim()) periods.add(value.trim());
  }
  return [...periods].sort();
}

function rememberFile(name: string, response: { status: number; body: string }, files: Map<string, CachedFile>): void {
  if (response.status !== 200 || !response.body) return;
  try {
    files.set(name, { body: response.body, payload: JSON.parse(response.body) as unknown });
  } catch {
    // 对不上的文件不提供下载，避免把错误页当成公开数据。
  }
}

export type LppDownloadFile = { path: string; label: string; desc: string; rows?: number; href: string };

export function lppDownloadFiles(): LppDownloadFile[] {
  if (!fileCache) return [];
  return LPP_PUBLIC_FILES.flatMap((file) => {
    const cached = fileCache?.get(file.name);
    if (!cached) return [];
    const payload = cached.payload;
    const data = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as { total?: unknown; data?: unknown }).data : null;
    const total = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as { total?: unknown }).total : null;
    const rows = typeof total === "number" && Array.isArray(data) && data.length === total ? total : Array.isArray(data) ? data.length : undefined;
    const periods = periodsOf(payload);
    const desc = [`与 ${LPP_ORIGIN}/${file.name} 一致，打开页面时读取，不写入红果快照`];
    if (periods.length) desc.push(`榜期 ${periods.join("、")}`);
    return [{
      path: `${LPP_ORIGIN}/${file.name}`,
      label: file.label,
      desc: desc.join("。"),
      rows,
      href: `/api/drama-boards/lppdj/files/${file.name}`,
    }];
  });
}

export function lppDownloadBody(name: string): { body: string; filename: string } | null {
  if (!LPP_PUBLIC_FILES.some((file) => file.name === name)) return null;
  const cached = fileCache?.get(name);
  return cached ? { body: cached.body, filename: name } : null;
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
    const [board, catalog, tags, dramas, overview] = await Promise.all([
      get(LPP_BOARD_URL), get(LPP_CATALOG_URL), get(LPP_TAG_URL), get(LPP_DRAMA_URL), get(LPP_OVERVIEW_URL),
    ]);
    if (board.status !== 200 || catalog.status !== 200) {
      const result: LppLoad = { ok: false, reason: "upstream_unavailable", message: "绿泡泡榜单没有返回数据", fetchedAt, sourceUrl: LPP_SOURCE_URL };
      if (cache?.result.ok) return cache.result;
      cache = { at: now, result };
      return result;
    }
    const files = new Map<string, CachedFile>();
    rememberFile("board_daily.json", board, files);
    rememberFile("catalog.json", catalog, files);
    rememberFile("tag_daily.json", tags, files);
    rememberFile("drama_daily.json", dramas, files);
    rememberFile("overview.json", overview, files);
    let tagPayload: unknown = null;
    if (tags.status === 200) {
      try { tagPayload = JSON.parse(tags.body) as unknown; } catch { tagPayload = null; }
    }
    let overviewPayload: unknown = null;
    if (overview.status === 200) {
      try { overviewPayload = JSON.parse(overview.body) as unknown; } catch { overviewPayload = null; }
    }
    const data = buildLppSnapshot(JSON.parse(board.body) as unknown, JSON.parse(catalog.body) as unknown, fetchedAt, tagPayload, overviewPayload);
    if (!data) {
      const result: LppLoad = { ok: false, reason: "invalid", message: "绿泡泡榜单的数据格式对不上", fetchedAt, sourceUrl: LPP_SOURCE_URL };
      if (cache?.result.ok) return cache.result;
      cache = { at: now, result };
      return result;
    }
    fileCache = files;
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
