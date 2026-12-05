// Scheduled refresh for the Hema (kuaikaw.cn) and Xifan catalogs.
// One run updates both. Lists are walked to the end: Hema /browse/0/{page}
// until an empty page, Xifan aggregationPage while result.hasMore and offset advances.
// Official public pages only. No cookies, no X-Bogus / a_bogus / msToken, no playback files.
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { beijingIso } from "@aihot/contracts/time";
import { REPO_ROOT } from "@aihot/backend/config";
import { EDITION_PUBLIC_DIR } from "../edition-status.ts";
import {
  HEMA_ORIGIN, HEMA_SOURCE_URL, XIFAN_API_ORIGIN, XIFAN_SOURCE_URL,
  applyHemaDetail, applyXifanDetail, catalogFromHemaHome, emptyXifanCatalog,
  parseHemaBook, xifanLeaves, xifanPublicId, xifanShowsFromPage,
  type HemaBook, type HemaCatalog, type HemaColumn, type XifanCatalog, type XifanGenre, type XifanPoint, type XifanShow,
} from "./partners.ts";

const UA = "Mozilla/5.0 (compatible; DuanjuRadarBot/1.0; +https://duanjuradar.com/about)";
const MEDIA_PATH = /\.(?:mp4|m3u8|m4s|ts)(?:$|\?)/i;
const BANNED_KEYS = new Set(["playUrl", "play_url", "mp4", "m3u8", "chapterVideoVo", "videoUrl", "video302"]);

export const HEMA_HOME_URL = `${HEMA_ORIGIN}/`;
export const XIFAN_SITE_URL = "https://www.youlishipin.com/";
export const DEFAULT_HEMA_PAGE_CAP = 2000;
export const DEFAULT_XIFAN_PAGE_CAP = 100;

export type PartnerResponse = { status: number; text: string };
export type PartnerFetch = (url: string) => Promise<PartnerResponse>;

export type PlatformCounts = {
  updated: number;
  ingested: number;
  errors: string[];
};

export type PartnerReceipt = {
  fetchedAt: string;
  hema: PlatformCounts & { books: number; columns: number; browsePages: number; browseComplete: boolean };
  xifan: PlatformCounts & { shows: number; genres: number };
};

export function hemaBrowseUrl(page: number): string {
  return `${HEMA_ORIGIN}/browse/0/${page}`;
}

export function hemaDetailUrl(bookId: string): string {
  return `${HEMA_ORIGIN}/drama/${bookId}`;
}

export function xifanApiUrl(resource: "portalPage" | "getDuanjuInfo", params: Record<string, string>): string {
  const query = new URLSearchParams({ ...params, version: "2001001", androidVersionCode: "28" });
  return `${XIFAN_API_ORIGIN}/xifan/drama/${resource}?${query}`;
}

export function partnerHeaders(url: string): Record<string, string> {
  const headers: Record<string, string> = {
    accept: "text/html,application/json",
    "user-agent": UA,
  };
  const host = new URL(url).hostname.toLowerCase();
  if (host === "www.kuaikaw.cn" || host.endsWith(".kuaikaw.cn")) {
    headers.referer = "https://www.kuaikaw.cn/";
    headers.origin = "https://www.kuaikaw.cn";
  }
  return headers;
}

/** Official catalog hosts only. Media paths are refused so a redirect cannot pull a video file. */
export function allowedPartnerUrl(raw: string): boolean {
  let url: URL;
  try { url = new URL(raw); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (MEDIA_PATH.test(url.pathname) || url.pathname.includes("video302")) return false;
  const host = url.hostname.toLowerCase();
  return host === "www.kuaikaw.cn" || host === "xifan-api-cn.youlishipin.com" || host === "www.youlishipin.com";
}

export function mergeHemaBook(prev: HemaBook | undefined, incoming: HemaBook): HemaBook {
  if (!prev) return { ...incoming };
  return {
    ...prev,
    ...incoming,
    bookId: incoming.bookId,
    title: incoming.title || prev.title,
    cover: incoming.cover ?? prev.cover,
    introduction: incoming.introduction ?? prev.introduction,
    tags: incoming.tags.length ? incoming.tags : prev.tags,
    episodes: incoming.episodes ?? prev.episodes,
    followCount: incoming.followCount ?? prev.followCount,
    actor: incoming.actor ?? prev.actor,
    actress: incoming.actress ?? prev.actress,
    statusDesc: incoming.statusDesc ?? prev.statusDesc,
    chapters: incoming.chapters?.length ? incoming.chapters : prev.chapters,
  };
}

export function mergeXifanShow(prev: XifanShow | undefined, incoming: XifanShow, fetchedAt: string): XifanShow {
  const observedBinge = incoming.bingeWatchNumber;
  const observedHeat = incoming.playViewText;
  const merged: XifanShow = {
    ...(prev ?? {}),
    ...incoming,
    source: incoming.source,
    duanjuId: incoming.duanjuId,
    title: incoming.title || prev?.title || "",
    cover: incoming.cover ?? prev?.cover ?? null,
    desc: incoming.desc ?? prev?.desc ?? null,
    total: incoming.total ?? prev?.total ?? null,
    updateStatus: incoming.updateStatus ?? prev?.updateStatus ?? null,
    categories: incoming.categories.length ? incoming.categories : (prev?.categories ?? []),
    tags: incoming.tags.length ? incoming.tags : (prev?.tags ?? []),
    playViewText: incoming.playViewText ?? prev?.playViewText ?? null,
    bingeWatchNumber: incoming.bingeWatchNumber ?? prev?.bingeWatchNumber ?? null,
    actors: incoming.actors.length ? incoming.actors : (prev?.actors ?? []),
    qualification: incoming.qualification ?? prev?.qualification ?? null,
    jumpUrl: incoming.jumpUrl ?? prev?.jumpUrl ?? null,
    episodes: incoming.episodes?.length ? incoming.episodes : prev?.episodes,
    points: prev?.points,
  };
  return appendXifanPoint(merged, fetchedAt, observedBinge, observedHeat);
}

function appendXifanPoint(show: XifanShow, fetchedAt: string, binge: number | null, heat: string | null): XifanShow {
  const point: XifanPoint = { at: fetchedAt };
  if (binge != null) point.bingeWatchNumber = binge;
  if (heat) point.playViewText = heat;
  if (point.bingeWatchNumber == null && !point.playViewText) return show;
  const points = [...(show.points ?? [])];
  if (points.some((item) => item.at === fetchedAt)) return { ...show, points };
  points.push(point);
  return { ...show, points };
}

type HemaCollected = {
  homepage: HemaCatalog | null;
  browseBooks: HemaBook[];
  browseGenres: string[];
  browsePages: number;
  browseComplete: boolean;
  errors: string[];
};

type XifanCollected = {
  genres: XifanGenre[] | null;
  lists: Array<{ name: string; ids: string[]; complete: boolean }>;
  shows: XifanShow[];
  officialSite: string | null;
  errors: string[];
};

export async function runPartners(options: {
  fetch: PartnerFetch;
  dest: string;
  now?: Date;
  gapMs?: number;
  maxHemaPages?: number;
  maxXifanPages?: number;
  details?: boolean;
}): Promise<PartnerReceipt> {
  const fetchedAt = beijingIso(options.now ?? new Date());
  const gapMs = options.gapMs ?? 0;
  const details = options.details !== false;
  const hemaFile = path.join(options.dest, "hema", "catalog.json");
  const xifanFile = path.join(options.dest, "xifan", "catalog.json");
  const hema = await collectHema(options.fetch, {
    gapMs,
    maxPages: options.maxHemaPages ?? DEFAULT_HEMA_PAGE_CAP,
    details,
  }).catch((error: unknown) => ({
    homepage: null,
    browseBooks: [],
    browseGenres: [],
    browsePages: 0,
    browseComplete: false,
    errors: [message(error)],
  } satisfies HemaCollected));
  const hemaNext = applyHema(readCatalog<HemaCatalog>(hemaFile), hema, fetchedAt);
  // Save Hema before Xifan starts, so a later failure cannot drop a finished Hema walk.
  if (hemaNext.wrote && hemaNext.catalog) {
    atomicWrite(hemaFile, stripPlayback(hemaNext.catalog));
    atomicWrite(path.join(options.dest, "hema", "snapshots", `${stampOf(fetchedAt)}.json`), {
      fetchedAt,
      sourceUrl: HEMA_SOURCE_URL,
      errors: hema.errors,
      browsePages: hema.browsePages,
      browseComplete: hema.browseComplete,
      columns: hemaNext.catalog.columns.map((column) => ({ name: column.name, bookIds: column.bookIds })),
      genres: hemaNext.catalog.genres,
      bookCount: Object.keys(hemaNext.catalog.books).length,
    });
  }
  const xifan = await collectXifan(options.fetch, {
    gapMs,
    maxPages: options.maxXifanPages ?? DEFAULT_XIFAN_PAGE_CAP,
    details,
  }).catch((error: unknown) => ({
    genres: null,
    lists: [],
    shows: [],
    officialSite: null,
    errors: [message(error)],
  } satisfies XifanCollected));
  const xifanNext = applyXifan(readCatalog<XifanCatalog>(xifanFile), xifan, fetchedAt);
  if (xifanNext.wrote && xifanNext.catalog) {
    atomicWrite(xifanFile, stripPlayback(xifanNext.catalog));
    atomicWrite(path.join(options.dest, "xifan", "snapshots", `${stampOf(fetchedAt)}.json`), {
      fetchedAt,
      sourceUrl: XIFAN_SOURCE_URL,
      errors: xifan.errors,
      genres: xifanNext.catalog.genres,
      lists: xifanNext.catalog.lists.map((list) => ({ name: list.name, count: list.ids.length })),
      showCount: Object.keys(xifanNext.catalog.shows).length,
      officialSite: xifanNext.catalog.officialSite,
    });
  }

  const receipt: PartnerReceipt = {
    fetchedAt,
    hema: {
      updated: hemaNext.updated,
      ingested: hemaNext.ingested,
      books: hemaNext.catalog ? Object.keys(hemaNext.catalog.books).length : 0,
      columns: hemaNext.catalog?.columns.length ?? 0,
      browsePages: hema.browsePages,
      browseComplete: hema.browseComplete,
      errors: hema.errors,
    },
    xifan: {
      updated: xifanNext.updated,
      ingested: xifanNext.ingested,
      shows: xifanNext.catalog ? Object.keys(xifanNext.catalog.shows).length : 0,
      genres: xifanNext.catalog?.genres.length ?? 0,
      errors: xifan.errors,
    },
  };
  atomicWrite(path.join(options.dest, "partners-receipt.json"), receipt);
  return receipt;
}

export function partnersDataDir(): string {
  const override = process.env.PARTNERS_DATA_DIR;
  if (override) return override;
  const root = process.env.DUANJU_RADAR_ROOT || REPO_ROOT;
  return path.join(root, EDITION_PUBLIC_DIR, "data");
}

export async function collectHema(fetch: PartnerFetch, options: { gapMs: number; maxPages: number; details: boolean }): Promise<HemaCollected> {
  const errors: string[] = [];
  let homepage: HemaCatalog | null = null;
  try {
    homepage = catalogFromHemaHome(await readNextData(fetch, HEMA_HOME_URL), "");
    if (!homepage) throw new Error("河马首页没有栏目");
  } catch (error) {
    errors.push(`河马首页: ${message(error)}`);
  }

  const browseBooks: HemaBook[] = [];
  const browseGenres: string[] = [];
  let browsePages = 0;
  let browseComplete = false;
  let previousFirst: string | null = null;
  try {
    for (let page = 1; page <= options.maxPages; page += 1) {
      if (page > 1) await sleep(options.gapMs);
      const props = await readNextData(fetch, hemaBrowseUrl(page));
      const record = asRecord(props);
      const list = record && Array.isArray(record.bookList) ? record.bookList : null;
      if (!list) throw new Error(`浏览第 ${page} 页没有 bookList`);
      if (list.length === 0) {
        if (page === 1) throw new Error("浏览第一页是空的");
        browseComplete = true;
        break;
      }
      const books = list.flatMap((item) => {
        const book = parseHemaBook(item);
        return book ? [book] : [];
      });
      if (!books.length) throw new Error(`浏览第 ${page} 页没有剧`);
      if (previousFirst && books[0]!.bookId === previousFirst) throw new Error(`浏览第 ${page} 页没有往后翻`);
      previousFirst = books[0]!.bookId;
      browseBooks.push(...books);
      if (!browseGenres.length) browseGenres.push(...genreNames(props));
      browsePages += 1;
      if (page === options.maxPages) errors.push("河马浏览达到页数上限，这一轮不把未完成的库当成全量");
    }
  } catch (error) {
    errors.push(`河马浏览: ${message(error)}`);
    browseComplete = false;
  }

  const byId = new Map<string, HemaBook>();
  for (const book of browseBooks) byId.set(book.bookId, mergeHemaBook(byId.get(book.bookId), book));
  if (homepage) {
    for (const book of Object.values(homepage.books)) byId.set(book.bookId, mergeHemaBook(byId.get(book.bookId), book));
  }

  if (options.details) {
    for (const book of byId.values()) {
      await sleep(options.gapMs);
      try {
        const props = await readNextData(fetch, hemaDetailUrl(book.bookId));
        byId.set(book.bookId, withHemaDetail(book, props));
      } catch (error) {
        errors.push(`河马详情 ${book.bookId}: ${message(error)}`);
      }
    }
  }

  return { homepage, browseBooks: [...byId.values()], browseGenres, browsePages, browseComplete, errors };
}

export async function collectXifan(fetch: PartnerFetch, options: { gapMs: number; maxPages: number; details: boolean }): Promise<XifanCollected> {
  const errors: string[] = [];
  let genres: XifanGenre[] | null = null;
  try {
    genres = await xifanGenres(fetch, options.maxPages);
    if (!genres.length) throw new Error("西饭没有叶子题材");
  } catch (error) {
    errors.push(`西饭题材: ${message(error)}`);
    return { genres: null, lists: [], shows: [], officialSite: null, errors };
  }

  const shows = new Map<string, XifanShow>();
  const lists: Array<{ name: string; ids: string[]; complete: boolean }> = [];
  for (const genre of genres) {
    const ids: string[] = [];
    const seen = new Set<string>();
    let offset = 0;
    let complete = false;
    try {
      for (let page = 1; page <= options.maxPages; page += 1) {
        await sleep(options.gapMs);
        const result = await readXifan(fetch, xifanApiUrl("portalPage", {
          reqType: "aggregationPage",
          offset: String(offset),
          categoryId: String(genre.categoryId),
          categoryNames: genre.name,
          categoryVersion: String(genre.version),
        }));
        const pageShows = xifanShowsFromPage(result);
        for (const show of pageShows) {
          const id = xifanPublicId(show.source, show.duanjuId);
          if (!seen.has(id)) {
            seen.add(id);
            ids.push(id);
          }
          shows.set(id, mergeShowFields(shows.get(id), show));
        }
        const cursor = aggregationCursor(result);
        if (!cursor.hasMore) {
          complete = true;
          break;
        }
        if (cursor.nextOffset == null || cursor.nextOffset <= offset) {
          throw new Error(`${genre.name} 的 hasMore 没有给出下一页 offset`);
        }
        offset = cursor.nextOffset;
        if (page === options.maxPages) errors.push(`西饭 ${genre.name} 达到页数上限`);
      }
    } catch (error) {
      errors.push(`西饭 ${genre.name}: ${message(error)}`);
      complete = false;
    }
    lists.push({ name: genre.name, ids, complete });
  }

  if (options.details) {
    for (const show of shows.values()) {
      await sleep(options.gapMs);
      try {
        const detail = await readXifan(fetch, xifanApiUrl("getDuanjuInfo", { source: show.source, duanjuId: show.duanjuId }));
        const id = xifanPublicId(show.source, show.duanjuId);
        shows.set(id, withXifanDetail(show, detail));
      } catch (error) {
        errors.push(`西饭详情 ${show.source}:${show.duanjuId}: ${message(error)}`);
      }
    }
  }

  let officialSite: string | null = null;
  try {
    await sleep(options.gapMs);
    const response = await fetch(XIFAN_SITE_URL);
    if (response.status === 200 && (response.text.includes("西饭") || response.text.toLowerCase().includes("youlishipin"))) {
      officialSite = XIFAN_SITE_URL;
    }
  } catch (error) {
    errors.push(`西饭官网: ${message(error)}`);
  }

  return { genres, lists, shows: [...shows.values()], officialSite, errors };
}

function applyHema(prev: HemaCatalog | null, run: HemaCollected, fetchedAt: string): { catalog: HemaCatalog | null; updated: number; ingested: number; wrote: boolean } {
  const touched = run.homepage != null || run.browseBooks.length > 0;
  if (!touched) return { catalog: prev, updated: 0, ingested: 0, wrote: false };
  const books: Record<string, HemaBook> = { ...(prev?.books ?? {}) };
  let updated = 0;
  let ingested = 0;
  for (const book of run.browseBooks) {
    const prior = books[book.bookId];
    if (prior) updated += 1;
    else ingested += 1;
    books[book.bookId] = mergeHemaBook(prior, book);
  }
  const columns = run.homepage ? run.homepage.columns.map(copyColumn) : (prev?.columns ?? []);
  const genres = run.homepage?.genres?.length ? run.homepage.genres : (run.browseGenres.length ? run.browseGenres : (prev?.genres ?? []));
  return {
    catalog: { fetchedAt, sourceUrl: HEMA_SOURCE_URL, columns, genres, books },
    updated,
    ingested,
    wrote: true,
  };
}

function applyXifan(prev: XifanCatalog | null, run: XifanCollected, fetchedAt: string): { catalog: XifanCatalog | null; updated: number; ingested: number; wrote: boolean } {
  if (!run.genres) return { catalog: prev, updated: 0, ingested: 0, wrote: false };
  const shows: Record<string, XifanShow> = { ...(prev?.shows ?? {}) };
  let updated = 0;
  let ingested = 0;
  for (const show of run.shows) {
    const id = xifanPublicId(show.source, show.duanjuId);
    const prior = shows[id];
    if (prior) updated += 1;
    else ingested += 1;
    shows[id] = mergeXifanShow(prior, show, fetchedAt);
  }
  const previousLists = new Map((prev?.lists ?? []).map((list) => [list.name, list.ids]));
  const lists = run.genres.map((genre) => {
    const fetched = run.lists.find((list) => list.name === genre.name);
    if (fetched?.complete) return { name: genre.name, ids: fetched.ids };
    const kept = previousLists.get(genre.name);
    return { name: genre.name, ids: kept ? [...kept] : [] };
  });
  const officialSite = run.officialSite ?? prev?.officialSite ?? null;
  return {
    catalog: { fetchedAt, sourceUrl: XIFAN_SOURCE_URL, genres: run.genres, lists, shows, officialSite },
    updated,
    ingested,
    wrote: true,
  };
}

function copyColumn(column: HemaColumn): HemaColumn {
  return { id: column.id, name: column.name, bookIds: [...column.bookIds] };
}

/** Field merge during a single run. Trend points are appended once, when the run is saved. */
function mergeShowFields(prev: XifanShow | undefined, incoming: XifanShow): XifanShow {
  if (!prev) return { ...incoming, points: undefined };
  return mergeKeepingObserved(prev, incoming);
}

function mergeKeepingObserved(prev: XifanShow, incoming: XifanShow): XifanShow {
  return {
    ...prev,
    ...incoming,
    cover: incoming.cover ?? prev.cover,
    desc: incoming.desc ?? prev.desc,
    total: incoming.total ?? prev.total,
    updateStatus: incoming.updateStatus ?? prev.updateStatus,
    categories: incoming.categories.length ? incoming.categories : prev.categories,
    tags: incoming.tags.length ? incoming.tags : prev.tags,
    playViewText: incoming.playViewText ?? prev.playViewText,
    bingeWatchNumber: incoming.bingeWatchNumber ?? prev.bingeWatchNumber,
    actors: incoming.actors.length ? incoming.actors : prev.actors,
    qualification: incoming.qualification ?? prev.qualification,
    jumpUrl: incoming.jumpUrl ?? prev.jumpUrl,
    episodes: incoming.episodes?.length ? incoming.episodes : prev.episodes,
    points: undefined,
  };
}

function withHemaDetail(base: HemaBook, pageProps: unknown): HemaBook {
  const scratch: HemaCatalog = { fetchedAt: "", sourceUrl: HEMA_SOURCE_URL, columns: [], genres: [], books: { [base.bookId]: base } };
  const detailed = applyHemaDetail(scratch, pageProps);
  if (!detailed) return base;
  return mergeHemaBook(base, detailed);
}

function withXifanDetail(base: XifanShow, result: unknown): XifanShow {
  const catalog = emptyXifanCatalog("", []);
  const id = xifanPublicId(base.source, base.duanjuId);
  catalog.shows[id] = { ...base, points: undefined };
  const detailed = applyXifanDetail(catalog, result);
  if (!detailed) return base;
  return { ...detailed, points: undefined };
}

async function xifanGenres(fetch: PartnerFetch, maxPages: number): Promise<XifanGenre[]> {
  const leaves: XifanGenre[] = [];
  const seen = new Set<string>();
  let offset = 0;
  for (let page = 1; page <= maxPages; page += 1) {
    const params: Record<string, string> = { reqType: "duanjuCategory" };
    if (page > 1) params.offset = String(offset);
    const result = await readXifan(fetch, xifanApiUrl("portalPage", params));
    for (const genre of xifanLeaves(result)) {
      const key = `${genre.categoryId}:${genre.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      leaves.push(genre);
    }
    const cursor = aggregationCursor(result);
    // This response currently sets hasMore without an offset. Stop unless a cursor actually advances.
    if (!cursor.hasMore || cursor.nextOffset == null || cursor.nextOffset <= offset) break;
    offset = cursor.nextOffset;
  }
  return leaves;
}

function aggregationCursor(result: unknown): { hasMore: boolean; nextOffset: number | null } {
  const row = asRecord(result);
  const offset = row ? finite(row.offset) : null;
  return { hasMore: row?.hasMore === true, nextOffset: offset == null ? null : Math.round(offset) };
}

async function readNextData(fetch: PartnerFetch, url: string): Promise<unknown> {
  const text = await readOk(fetch, url);
  const match = text.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match?.[1]) throw new Error("页面没有 __NEXT_DATA__");
  const payload = JSON.parse(match[1]) as { props?: { pageProps?: unknown } };
  return payload.props?.pageProps;
}

async function readXifan(fetch: PartnerFetch, url: string): Promise<unknown> {
  const text = await readOk(fetch, url);
  const payload = JSON.parse(text) as { ret?: number; result?: unknown };
  if (payload.ret !== 0 || !payload.result || typeof payload.result !== "object") throw new Error("没有返回结果");
  return payload.result;
}

async function readOk(fetch: PartnerFetch, url: string): Promise<string> {
  if (!allowedPartnerUrl(url)) throw new Error(`拒绝的地址 ${url}`);
  const response = await fetch(url);
  if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
  return response.text;
}

function genreNames(pageProps: unknown): string[] {
  const page = asRecord(pageProps);
  const list = page && Array.isArray(page.typeThreeList) ? page.typeThreeList : [];
  const names: string[] = [];
  for (const item of list) {
    const name = asRecord(item) ? asStr(asRecord(item)?.name) : null;
    if (name && name !== "全部" && !names.includes(name)) names.push(name);
  }
  return names;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function asStr(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text || null;
}

function finite(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function stripPlayback(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripPlayback);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (BANNED_KEYS.has(key)) continue;
      out[key] = stripPlayback(item);
    }
    return out;
  }
  return value;
}

function readCatalog<T>(file: string): T | null {
  if (!existsSync(file)) return null;
  try {
    const data = JSON.parse(readFileSync(file, "utf8")) as T;
    if (!data || typeof data !== "object") return null;
    return data;
  } catch {
    return null;
  }
}

function atomicWrite(file: string, payload: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`);
  renameSync(tmp, file);
}

export function stampOf(fetchedAt: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.\d{3}([+-]\d{2}):(\d{2})$/.exec(fetchedAt);
  if (!match) throw new Error(`fetchedAt 不是北京时间 ${fetchedAt}`);
  return `${match[1]}${match[2]}${match[3]}T${match[4]}${match[5]}${match[6]}${match[7]}${match[8]}`;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}
