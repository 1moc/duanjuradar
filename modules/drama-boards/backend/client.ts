// Reads the operator-uploaded snapshot first (apps/web/public/boards-app).
// Tests inject a getter so this file never opens the network under npm test.
// If a test did not inject a getter and the snapshot file exists, the local file is used
// instead of the network. GitHub Pages remains a fallback only when no snapshot is present.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "@aihot/backend/config";
import { guardedFetch, requireOk } from "@aihot/backend/lib/http-fetch";
import { EDITION_PUBLIC_DIR } from "../edition-status.ts";
import {
  BOARD_IDS, DEFAULT_SOURCE, DEFAULT_SOURCE_URL,
  type BoardChart, type BoardId, type InsightItem, type LoadResult,
  type MoverItem, type MoverList, type PotentialItem, type SourceStatus, type TagStat,
} from "./types.ts";

export type JsonGetter = (url: string) => Promise<{ status: number; body: string }>;

const DEFAULT_TTL_MS = 15 * 60 * 1000;
const ERROR_TTL_MS = 60 * 1000;

let injected: JsonGetter | null = null;
let sourceUrlOverride: string | null = null;
const cache = new Map<string, { at: number; ttl: number; result: LoadResult<unknown> }>();

export function setDramaBoardsGetter(getter: JsonGetter | null): void {
  injected = getter;
  cache.clear();
}

export function setDramaBoardsSourceUrl(url: string | null): void {
  sourceUrlOverride = url ? url.replace(/\/+$/, "") : null;
  cache.clear();
}

export function clearDramaBoardsCache(): void {
  cache.clear();
}

export function dramaBoardsSourceUrl(): string {
  return (sourceUrlOverride || process.env.DRAMA_BOARDS_SOURCE_URL || DEFAULT_SOURCE_URL).replace(/\/+$/, "");
}

async function defaultGet(url: string): Promise<{ status: number; body: string }> {
  const res = requireOk(await guardedFetch(url, {
    timeoutMs: 12_000,
    maxBytes: 2_000_000,
    headers: { accept: "application/json" },
  }), url);
  return { status: res.status, body: res.text() };
}

function snapshotFile(rel: string): string {
  return path.join(REPO_ROOT, EDITION_PUBLIC_DIR, rel.replace(/^\/+/, ""));
}

export function snapshotPublicPath(rel: string): string {
  return `/boards-app/${rel.replace(/^\/+/, "")}`;
}

function readSnapshot(rel: string): string | null {
  const file = snapshotFile(rel);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

async function loadJson<T>(rel: string, parse: (raw: unknown) => T | null): Promise<LoadResult<T>> {
  const useSnapshot = !injected && readSnapshot(rel) != null;
  const sourceUrl = useSnapshot ? snapshotPublicPath(rel) : dramaBoardsSourceUrl();
  const url = useSnapshot ? snapshotPublicPath(rel) : `${sourceUrl}/${rel.replace(/^\/+/, "")}`;
  const hit = cache.get(url);
  const now = Date.now();
  if (hit && now - hit.at < hit.ttl) {
    if (useSnapshot) {
      const stamp = existsSync(snapshotFile(rel)) ? statSync(snapshotFile(rel)).mtimeMs : 0;
      if (stamp <= hit.at) return hit.result as LoadResult<T>;
    } else {
      return hit.result as LoadResult<T>;
    }
  }
  const fetchedAt = new Date().toISOString();
  try {
    let status = 200;
    let body = "";
    if (useSnapshot) {
      body = readSnapshot(rel) ?? "";
    } else {
      const get = injected ?? defaultGet;
      const got = await get(useSnapshot ? url : `${dramaBoardsSourceUrl()}/${rel.replace(/^\/+/, "")}`);
      status = got.status;
      body = got.body;
    }
    if (status !== 200) {
      const result: LoadErrorish = { ok: false, reason: status === 404 ? "not_found" : "upstream_unavailable", message: `上游返回 HTTP ${status}`, fetchedAt, sourceUrl };
      cache.set(url, { at: now, ttl: ERROR_TTL_MS, result });
      return result;
    }
    let raw: unknown;
    try { raw = JSON.parse(body); } catch {
      const result: LoadErrorish = { ok: false, reason: "invalid", message: "上游返回的不是 JSON", fetchedAt, sourceUrl };
      cache.set(url, { at: now, ttl: ERROR_TTL_MS, result });
      return result;
    }
    const data = parse(raw);
    if (!data) {
      const result: LoadErrorish = { ok: false, reason: "invalid", message: "上游 JSON 缺少本栏目需要的字段", fetchedAt, sourceUrl };
      cache.set(url, { at: now, ttl: ERROR_TTL_MS, result });
      return result;
    }
    const result: LoadResult<T> = { ok: true, fetchedAt, sourceUrl, data };
    cache.set(url, { at: now, ttl: DEFAULT_TTL_MS, result });
    return result;
  } catch (error) {
    const result: LoadErrorish = {
      ok: false,
      reason: "upstream_unavailable",
      message: error instanceof Error ? error.message.slice(0, 200) : "无法读取上游数据",
      fetchedAt,
      sourceUrl,
    };
    cache.set(url, { at: now, ttl: ERROR_TTL_MS, result });
    return result;
  }
}

type LoadErrorish = Extract<LoadResult<unknown>, { ok: false }>;

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const asStr = (v: unknown): string | null => typeof v === "string" && v ? v : null;
const asNum = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const asArr = (v: unknown): unknown[] => Array.isArray(v) ? v : [];

export function parseStatus(raw: unknown): SourceStatus | null {
  const o = asRecord(raw);
  if (!o) return null;
  const latest = asStr(o.latest_date);
  const boardsRaw = asRecord(o.boards) ?? {};
  const boards: SourceStatus["boards"] = {};
  for (const [id, val] of Object.entries(boardsRaw)) {
    const b = asRecord(val);
    if (!b) continue;
    boards[id] = { label: asStr(b.label) || id, label_date: asStr(b.label_date) ?? undefined, count: asNum(b.count) ?? undefined };
  }
  return {
    source: asStr(o.source) || DEFAULT_SOURCE,
    label: asStr(o.label) || "红果短剧",
    latest_date: latest,
    fetched_at: asStr(o.fetched_at),
    generated_at: asStr(o.generated_at),
    stale: o.stale === true,
    first_date: asStr(o.first_date),
    history_days: asNum(o.history_days) ?? 0,
    boards,
    tracked: asNum(o.tracked) ?? undefined,
    requests: asNum(o.requests) ?? undefined,
    error_count: asNum(o.error_count) ?? undefined,
  };
}

function parseRow(raw: unknown): BoardChart["rows"][number] | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = asStr(o.id);
  const title = asStr(o.title);
  const rank = asNum(o.rank);
  if (!id || !title || rank == null) return null;
  return {
    id, title, rank,
    delta: asNum(o.delta),
    badge: asStr(o.badge),
    streak: asNum(o.streak) ?? undefined,
    best: asNum(o.best) ?? undefined,
    days_on: asNum(o.days_on) ?? undefined,
    first_on: asStr(o.first_on) ?? undefined,
    tags: asArr(o.tags).filter((t): t is string => typeof t === "string"),
    status_tags: asArr(o.status_tags).filter((t): t is string => typeof t === "string"),
    heat: asNum(o.heat) ?? 0,
    fav: asNum(o.fav) ?? undefined,
    like: asNum(o.like) ?? undefined,
    review_count: asNum(o.review_count) ?? undefined,
    age_days: asNum(o.age_days) ?? undefined,
    is_new: o.is_new === true,
    episodes: asNum(o.episodes) ?? undefined,
    kind: asStr(o.kind) ?? undefined,
  };
}

export function parseBoards(raw: unknown): { date: string | null; prev_date: string | null; boards: BoardChart[] } | null {
  const o = asRecord(raw);
  if (!o) return null;
  const pack = asRecord(o.boards);
  if (!pack) return null;
  const boards: BoardChart[] = [];
  const ids = Object.keys(pack).length ? Object.keys(pack) : [...BOARD_IDS];
  for (const id of ids) {
    const b = asRecord(pack[id]);
    if (!b) continue;
    const summaryRaw = asRecord(b.summary) ?? {};
    boards.push({
      id,
      label: asStr(b.label) || id,
      date: asStr(b.date) ?? asStr(o.date),
      prev_date: asStr(b.prev_date) ?? asStr(o.prev_date),
      rows: asArr(b.rows).map(parseRow).filter((r): r is NonNullable<typeof r> => !!r),
      dropped: asArr(b.dropped).map((d) => {
        const r = asRecord(d);
        return r && asStr(r.title) ? { id: asStr(r.id) ?? undefined, last_rank: asNum(r.last_rank) ?? undefined, title: asStr(r.title)! } : null;
      }).filter((r): r is NonNullable<typeof r> => !!r),
      summary: {
        count: asNum(summaryRaw.count) ?? 0,
        total_heat: asNum(summaryRaw.total_heat) ?? undefined,
        new_entries: asNum(summaryRaw.new_entries) ?? undefined,
        back_entries: asNum(summaryRaw.back_entries) ?? undefined,
        dropped: asNum(summaryRaw.dropped) ?? undefined,
        new_dramas: asNum(summaryRaw.new_dramas) ?? undefined,
        median_age: asNum(summaryRaw.median_age) ?? undefined,
        top_tags: asArr(summaryRaw.top_tags).filter((t): t is string => typeof t === "string"),
      },
    });
  }
  return { date: asStr(o.date), prev_date: asStr(o.prev_date), boards };
}

export function parseInsights(raw: unknown): { date: string | null; items: InsightItem[] } | null {
  const o = asRecord(raw);
  if (!o) return null;
  const items: InsightItem[] = [];
  for (const it of asArr(o.items)) {
    if (typeof it === "string" && it) { items.push({ text: it }); continue; }
    const r = asRecord(it);
    const text = r ? asStr(r.text) : null;
    if (!r || !text) continue;
    items.push({ kind: asStr(r.kind) ?? undefined, text, id: asStr(r.id) });
  }
  return { date: asStr(o.date), items };
}

export function parseMovers(raw: unknown): { date: string | null; prev_date: string | null; gap?: number; lists: Record<string, MoverList> } | null {
  const o = asRecord(raw);
  if (!o) return null;
  const listsRaw = asRecord(o.lists);
  if (!listsRaw) return null;
  const lists: Record<string, MoverList> = {};
  for (const [id, val] of Object.entries(listsRaw)) {
    const b = asRecord(val);
    if (!b) continue;
    lists[id] = {
      label: asStr(b.label) || id,
      field: asStr(b.field) ?? undefined,
      unit: asStr(b.unit) ?? undefined,
      desc: asStr(b.desc) ?? undefined,
      items: asArr(b.items).map(parseMover).filter((x): x is MoverItem => !!x),
    };
  }
  return { date: asStr(o.date), prev_date: asStr(o.prev_date), gap: asNum(o.gap) ?? undefined, lists };
}

function parseMover(raw: unknown): MoverItem | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = asStr(o.id);
  const title = asStr(o.title);
  if (!id || !title) return null;
  const ranksRaw = asRecord(o.ranks);
  const ranks: Record<string, number> = {};
  if (ranksRaw) for (const [k, v] of Object.entries(ranksRaw)) {
    const n = asNum(v);
    if (n != null) ranks[k] = n;
  }
  return {
    id, title,
    tags: asArr(o.tags).filter((t): t is string => typeof t === "string"),
    heat: asNum(o.heat) ?? undefined,
    fav: asNum(o.fav) ?? undefined,
    rating: asNum(o.rating) ?? undefined,
    age_days: asNum(o.age_days) ?? undefined,
    is_new: o.is_new === true,
    ranks,
    kind: asStr(o.kind) ?? undefined,
    value: asNum(o.value) ?? undefined,
    board: asStr(o.board) ?? undefined,
    board_label: asStr(o.board_label) ?? undefined,
    rank: asNum(o.rank) ?? undefined,
    reasons: asArr(o.reasons).filter((t): t is string => typeof t === "string"),
  };
}

export function parsePotential(raw: unknown): { date: string | null; max_age_days?: number; candidates?: number; items: PotentialItem[] } | null {
  const o = asRecord(raw);
  if (!o) return null;
  const items: PotentialItem[] = [];
  for (const it of asArr(o.items)) {
    const m = parseMover(it);
    if (!m) continue;
    const r = asRecord(it)!;
    items.push({
      ...m,
      score: asNum(r.score) ?? undefined,
      first_visible: asStr(r.first_visible) ?? undefined,
      episodes: asNum(r.episodes) ?? undefined,
      new_on: asArr(r.new_on).filter((t): t is string => typeof t === "string"),
    });
  }
  return { date: asStr(o.date), max_age_days: asNum(o.max_age_days) ?? undefined, candidates: asNum(o.candidates) ?? undefined, items };
}

export function parseTags(raw: unknown, board: string): { date: string | null; baseline_date: string | null; momentum_days?: number; label: string; tags: TagStat[]; rising: TagStat[]; falling: TagStat[] } | null {
  const o = asRecord(raw);
  if (!o) return null;
  const boards = asRecord(o.boards);
  if (!boards) return null;
  const b = asRecord(boards[board]);
  if (!b) {
    return {
      date: asStr(o.date),
      baseline_date: asStr(o.baseline_date),
      momentum_days: asNum(o.momentum_days) ?? undefined,
      label: board,
      tags: [],
      rising: [],
      falling: [],
    };
  }
  const parseTag = (raw: unknown): TagStat | null => {
    const r = asRecord(raw);
    const tag = r ? asStr(r.tag) : null;
    if (!r || !tag) return null;
    return {
      tag,
      count: asNum(r.count) ?? 0,
      count_share: asNum(r.count_share) ?? undefined,
      heat: asNum(r.heat) ?? undefined,
      heat_share: asNum(r.heat_share) ?? undefined,
      avg_rank: asNum(r.avg_rank) ?? undefined,
      momentum: asNum(r.momentum) ?? undefined,
      count_delta: asNum(r.count_delta) ?? undefined,
      top: asArr(r.top).map((t) => {
        const x = asRecord(t);
        return x && asStr(x.id) && asStr(x.title) ? { id: asStr(x.id)!, title: asStr(x.title)! } : null;
      }).filter((x): x is { id: string; title: string } => !!x),
    };
  };
  return {
    date: asStr(o.date),
    baseline_date: asStr(o.baseline_date),
    momentum_days: asNum(o.momentum_days) ?? undefined,
    label: asStr(b.label) || board,
    tags: asArr(b.tags).map(parseTag).filter((x): x is TagStat => !!x),
    rising: asArr(b.rising).map(parseTag).filter((x): x is TagStat => !!x),
    falling: asArr(b.falling).map(parseTag).filter((x): x is TagStat => !!x),
  };
}

const src = (id = DEFAULT_SOURCE) => `data/${encodeURIComponent(id)}`;

export const loadStatus = (id = DEFAULT_SOURCE) => loadJson(`${src(id)}/status.json`, parseStatus);
export const loadInsights = (id = DEFAULT_SOURCE) => loadJson(`${src(id)}/insights.json`, parseInsights);
export const loadBoards = (id = DEFAULT_SOURCE) => loadJson(`${src(id)}/boards.json`, parseBoards);
export const loadMovers = (id = DEFAULT_SOURCE) => loadJson(`${src(id)}/movers.json`, parseMovers);
export const loadPotential = (id = DEFAULT_SOURCE) => loadJson(`${src(id)}/potential.json`, parsePotential);
export const loadTags = (board: string, id = DEFAULT_SOURCE) => loadJson(`${src(id)}/tags.json`, (raw) => parseTags(raw, board));

export function isBoardId(v: string): v is BoardId {
  return (BOARD_IDS as readonly string[]).includes(v);
}
