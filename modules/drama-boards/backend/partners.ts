// Hema (kuaikaw.cn) and Xifan (visitor JSON) catalogs.
// Reads a local snapshot under boards-app/data, same idea as the Douyin store.
// Visitor GETs only. Playback URLs are never stored or returned.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "@aihot/backend/config";
import { EDITION_PUBLIC_DIR } from "../edition-status.ts";

export const HEMA_ORIGIN = "https://www.kuaikaw.cn";
export const HEMA_SOURCE_URL = `${HEMA_ORIGIN}/`;
export const XIFAN_API_ORIGIN = "https://xifan-api-cn.youlishipin.com";
export const XIFAN_SOURCE_URL = `${XIFAN_API_ORIGIN}/xifan/drama/portalPage`;

const HEMA_COLUMN_LABEL: Record<string, string> = {
  "短剧推荐": "推荐榜",
  "短剧精选": "短剧精选",
  "最新短剧": "最新短剧",
};

const MEDIA_PATH = /\.(?:mp4|m3u8|m4s|ts)(?:$|\?)/i;

export type HemaChapter = {
  index: number;
  title: string;
  likeNum: number | null;
  /** Source string. The platform does not define this as play count or favorites. */
  videoStarsNum: string | null;
  locked: boolean | null;
};

export type HemaBook = {
  bookId: string;
  title: string;
  cover: string | null;
  introduction: string | null;
  tags: Array<{ id: number; name: string }>;
  episodes: number | null;
  /** 关注 display text, original precision. */
  followCount: string | null;
  actor: string | null;
  actress: string | null;
  statusDesc: string | null;
  chapters?: HemaChapter[];
};

export type HemaColumn = { id: number; name: string; bookIds: string[] };

export type HemaCatalog = {
  fetchedAt: string;
  sourceUrl: string;
  columns: HemaColumn[];
  /** typeThreeList names, source order. */
  genres: string[];
  books: Record<string, HemaBook>;
};

export type XifanPoint = {
  at: string;
  bingeWatchNumber?: number;
  playViewText?: string;
};

export type XifanEpisode = {
  index: number;
  title: string;
  likeNum: number | null;
  duration: number | null;
  unlock: boolean | null;
};

export type XifanShow = {
  source: string;
  duanjuId: string;
  title: string;
  cover: string | null;
  desc: string | null;
  total: number | null;
  updateStatus: string | null;
  categories: string[];
  tags: string[];
  /** 热度 display text, original precision. */
  playViewText: string | null;
  /** 追剧. Absent when the source omitted it. */
  bingeWatchNumber: number | null;
  actors: string[];
  qualification: string | null;
  /** Official per-drama page only. Empty when the source has none. */
  jumpUrl: string | null;
  episodes?: XifanEpisode[];
  /**
   * Observations from updater runs. Only values the source actually returned.
   * Missing metrics are omitted, never stored as 0, and past dates are not backfilled.
   */
  points?: XifanPoint[];
};

export type XifanGenre = { categoryId: number; name: string; version: number };

export type XifanCatalog = {
  fetchedAt: string;
  sourceUrl: string;
  /** Leaf genres, source order. */
  genres: XifanGenre[];
  /** genre name → public ids in source order. Duplicate names stay as separate keys via index. */
  lists: Array<{ name: string; ids: string[] }>;
  shows: Record<string, XifanShow>;
  /** Verified official site, not a per-drama watch link. */
  officialSite: string | null;
};

export type PartnerLoad<T> =
  | { ok: true; fetchedAt: string; sourceUrl: string; data: T }
  | { ok: false; reason: "upstream_unavailable" | "invalid"; message: string; fetchedAt: string; sourceUrl: string };

const HEMA_ID = /^\d{5,20}$/;
const XIFAN_TOKEN = /^[A-Za-z0-9_-]{1,80}$/;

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

function httpsUrl(raw: string | null, hosts: string[]): string | null {
  if (!raw) return null;
  if (/[\u0000-\u001F]/.test(raw) || /^\s*javascript:/i.test(raw) || /^\s*data:/i.test(raw)) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!hosts.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) return null;
  if (MEDIA_PATH.test(url.pathname) || url.pathname.includes("video302")) return null;
  return url.toString();
}

const HEMA_COVER_HOSTS = ["zqkanshu.com", "kuaikaw.cn"];
const XIFAN_COVER_HOSTS = ["heytapimage.com", "youlishipin.com", "heytapmobi.com"];
const XIFAN_PAGE_HOSTS = ["youlishipin.com", "heytapmobi.com"];

export function hemaPublicId(bookId: string): string {
  return `hm.${bookId}`;
}

export function xifanPublicId(source: string, duanjuId: string): string {
  return `xf.${source}.${duanjuId}`;
}

export function parsePartnerId(id: string): { platform: "hema"; bookId: string } | { platform: "xifan"; source: string; duanjuId: string } | null {
  if (id.startsWith("hm.")) {
    const bookId = id.slice(3);
    return HEMA_ID.test(bookId) ? { platform: "hema", bookId } : null;
  }
  if (id.startsWith("xf.")) {
    const rest = id.slice(3);
    const dot = rest.indexOf(".");
    if (dot <= 0) return null;
    const source = rest.slice(0, dot);
    const duanjuId = rest.slice(dot + 1);
    if (!XIFAN_TOKEN.test(source) || !duanjuId || duanjuId.length > 120 || duanjuId.includes("/") || duanjuId.includes(".")) return null;
    return { platform: "xifan", source, duanjuId };
  }
  return null;
}

export function hemaTabLabel(name: string): string {
  return HEMA_COLUMN_LABEL[name] ?? name;
}

/** Documented official player. bookId is the only variable. */
export function officialHemaWatchUrl(bookId: string): string | null {
  if (!HEMA_ID.test(bookId)) return null;
  return `${HEMA_ORIGIN}/drama/${bookId}`;
}

/** A source jumpUrl that is an https page, never a media file. */
export function officialXifanWatchUrl(raw: string | null | undefined): string | null {
  return httpsUrl(asStr(raw) ?? (typeof raw === "string" ? raw : null), XIFAN_PAGE_HOSTS);
}

function hemaTags(raw: unknown): Array<{ id: number; name: string }> {
  if (!Array.isArray(raw)) return [];
  const tags: Array<{ id: number; name: string }> = [];
  for (const item of raw) {
    const row = asRecord(item);
    const name = row ? asStr(row.name) : null;
    const id = row ? finite(row.id) : null;
    if (!name || id == null) continue;
    tags.push({ id, name });
  }
  return tags;
}

export function parseHemaBook(raw: unknown): HemaBook | null {
  const row = asRecord(raw);
  const bookId = row ? asStr(row.bookId) : null;
  const title = row ? asStr(row.bookName) : null;
  if (!row || !bookId || !HEMA_ID.test(bookId) || !title) return null;
  const episodes = finite(row.totalChapterNum);
  return {
    bookId,
    title,
    cover: httpsUrl(asStr(row.coverWap), HEMA_COVER_HOSTS),
    introduction: asStr(row.introduction),
    tags: hemaTags(row.bookTypeThree),
    episodes: episodes != null ? Math.round(episodes) : null,
    followCount: asStr(row.followCount),
    actor: asStr(row.actor),
    actress: asStr(row.actress),
    statusDesc: asStr(row.statusDesc),
  };
}

function parseHemaChapters(raw: unknown): HemaChapter[] {
  if (!Array.isArray(raw)) return [];
  const chapters: HemaChapter[] = [];
  for (const item of raw) {
    const row = asRecord(item);
    if (!row) continue;
    const index = finite(row.chapterIndex);
    if (index == null) continue;
    const charge = asStr(row.isCharge);
    chapters.push({
      index: Math.round(index),
      title: asStr(row.chapterName) ?? `第 ${Math.round(index)} 集`,
      likeNum: finite(row.likeNum),
      videoStarsNum: asStr(row.videoStarsNum),
      locked: charge === "1" ? true : charge === "0" ? false : null,
    });
  }
  return chapters.sort((a, b) => a.index - b.index);
}

/** Homepage seoColumnVos + typeThreeList. Column order follows sort, then source order. */
export function catalogFromHemaHome(pageProps: unknown, fetchedAt: string): HemaCatalog | null {
  const page = asRecord(pageProps);
  const columnsRaw = page ? page.seoColumnVos : null;
  if (!page || !Array.isArray(columnsRaw)) return null;
  const books: Record<string, HemaBook> = {};
  const columns: HemaColumn[] = [];
  columnsRaw.forEach((item, index) => {
    const row = asRecord(item);
    const name = row ? asStr(row.name) : null;
    if (!row || !name) return;
    const id = finite(row.id) ?? index + 1;
    const sort = finite(row.sort) ?? index + 1;
    const infos = Array.isArray(row.bookInfos) ? row.bookInfos : [];
    const bookIds: string[] = [];
    for (const info of infos) {
      const book = parseHemaBook(info);
      if (!book) continue;
      books[book.bookId] = book;
      bookIds.push(book.bookId);
    }
    columns.push({ id: Math.round(id), name, bookIds, sort } as HemaColumn & { sort: number });
  });
  columns.sort((a, b) => ((a as HemaColumn & { sort: number }).sort - (b as HemaColumn & { sort: number }).sort));
  const stored = columns.map(({ id, name, bookIds }) => ({ id, name, bookIds }));
  const genres: string[] = [];
  const list = page.typeThreeList;
  if (Array.isArray(list)) {
    for (const item of list) {
      const name = asRecord(item) ? asStr(asRecord(item)?.name) : null;
      if (name && name !== "全部" && !genres.includes(name)) genres.push(name);
    }
  }
  if (!stored.length) return null;
  return { fetchedAt, sourceUrl: HEMA_SOURCE_URL, columns: stored, genres, books };
}

export function applyHemaDetail(catalog: HemaCatalog, pageProps: unknown): HemaBook | null {
  const page = asRecord(pageProps);
  const book = parseHemaBook(page?.bookInfoVo);
  if (!book) return null;
  const chapters = parseHemaChapters(page?.chapterList);
  if (chapters.length) book.chapters = chapters;
  catalog.books[book.bookId] = { ...catalog.books[book.bookId], ...book, chapters: chapters.length ? chapters : catalog.books[book.bookId]?.chapters };
  return catalog.books[book.bookId]!;
}

/** Browse page books join the library. They do not become a ranked board. */
export function addHemaBrowse(catalog: HemaCatalog, pageProps: unknown): number {
  const page = asRecord(pageProps);
  const list = page && Array.isArray(page.bookList) ? page.bookList : [];
  let added = 0;
  for (const item of list) {
    const book = parseHemaBook(item);
    if (!book) continue;
    if (!catalog.books[book.bookId]) added += 1;
    catalog.books[book.bookId] = { ...book, ...catalog.books[book.bookId], chapters: catalog.books[book.bookId]?.chapters };
    if (!catalog.books[book.bookId]!.introduction) catalog.books[book.bookId]!.introduction = book.introduction;
  }
  return added;
}

function walkXifanLeaves(node: unknown, into: XifanGenre[]) {
  const row = asRecord(node);
  if (!row) return;
  const subs = row.subCategories;
  if (Array.isArray(subs) && subs.length) {
    for (const sub of subs) walkXifanLeaves(sub, into);
    return;
  }
  const name = asStr(row.oppoCategory);
  const categoryId = finite(row.categoryId);
  if (!name || categoryId == null) return;
  const id = Math.round(categoryId);
  if (into.some((genre) => genre.categoryId === id && genre.name === name)) return;
  into.push({ categoryId: id, name, version: Math.round(finite(row.version) ?? 1) });
}

export function xifanLeaves(result: unknown): XifanGenre[] {
  const root = asRecord(result);
  const elements = root && Array.isArray(root.elements) ? root.elements : [];
  const leaves: XifanGenre[] = [];
  for (const element of elements) {
    const contents = asRecord(element)?.contents;
    if (!Array.isArray(contents)) continue;
    for (const item of contents) {
      const group = asRecord(item)?.categoryItemVo;
      walkXifanLeaves(group, leaves);
    }
  }
  return leaves;
}

export function parseXifanShow(raw: unknown): XifanShow | null {
  const row = asRecord(raw);
  const source = row ? asStr(row.source) : null;
  const duanjuId = row ? asStr(row.duanjuId) : null;
  const title = row ? asStr(row.title)?.replace(/<\/?tag>/g, "") : null;
  if (!row || !source || !XIFAN_TOKEN.test(source) || !duanjuId || duanjuId.includes("/") || duanjuId.includes(".") || !title) return null;
  const categories = Array.isArray(row.categories) ? row.categories.flatMap((item) => {
    const name = asStr(item);
    return name ? [name] : [];
  }) : [];
  const tagText = asStr(row.tags);
  const actors = Array.isArray(row.actorList) ? row.actorList.flatMap((item) => {
    const name = asRecord(item) ? asStr(asRecord(item)?.name) : null;
    return name ? [name] : [];
  }) : [];
  const binge = finite(row.bingeWatchNumber);
  return {
    source,
    duanjuId,
    title,
    cover: httpsUrl(asStr(row.coverImageUrl), XIFAN_COVER_HOSTS),
    desc: asStr(row.desc),
    total: finite(row.total) != null ? Math.round(finite(row.total)!) : null,
    updateStatus: asStr(row.updateStatus),
    categories,
    tags: tagText ? tagText.split(/[,，]/).map((part) => part.trim()).filter(Boolean) : [],
    playViewText: asStr(row.playViewText),
    bingeWatchNumber: binge != null ? Math.round(binge) : null,
    actors,
    qualification: asStr(row.qualification),
    jumpUrl: officialXifanWatchUrl(asStr(row.jumpUrl)),
  };
}

function parseXifanEpisodes(raw: unknown): XifanEpisode[] {
  if (!Array.isArray(raw)) return [];
  const episodes: XifanEpisode[] = [];
  for (const item of raw) {
    const row = asRecord(item);
    if (!row) continue;
    const index = finite(row.index);
    if (index == null) continue;
    const unlock = row.unlock;
    episodes.push({
      index: Math.round(index),
      title: asStr(row.title) ?? `第 ${Math.round(index)} 集`,
      likeNum: finite(row.likeNum),
      duration: finite(row.videoDuration),
      unlock: typeof unlock === "boolean" ? unlock : null,
    });
  }
  return episodes.sort((a, b) => a.index - b.index);
}

export function xifanShowsFromPage(result: unknown): XifanShow[] {
  const root = asRecord(result);
  const elements = root && Array.isArray(root.elements) ? root.elements : [];
  const shows: XifanShow[] = [];
  const seen = new Set<string>();
  for (const element of elements) {
    const contents = asRecord(element)?.contents;
    if (!Array.isArray(contents)) continue;
    for (const item of contents) {
      const show = parseXifanShow(asRecord(item)?.duanjuVo);
      if (!show) continue;
      const id = xifanPublicId(show.source, show.duanjuId);
      if (seen.has(id)) continue;
      seen.add(id);
      shows.push(show);
    }
  }
  return shows;
}

export function applyXifanDetail(catalog: XifanCatalog, result: unknown): XifanShow | null {
  const show = parseXifanShow(result);
  if (!show) return null;
  const episodes = parseXifanEpisodes(asRecord(result)?.episodeList);
  if (episodes.length) show.episodes = episodes;
  const id = xifanPublicId(show.source, show.duanjuId);
  const prev = catalog.shows[id];
  const merged: XifanShow = { ...prev, ...show, episodes: episodes.length ? episodes : prev?.episodes };
  if (merged.playViewText == null && prev?.playViewText) merged.playViewText = prev.playViewText;
  if (merged.bingeWatchNumber == null && prev?.bingeWatchNumber != null) merged.bingeWatchNumber = prev.bingeWatchNumber;
  if (merged.cover == null && prev?.cover) merged.cover = prev.cover;
  catalog.shows[id] = merged;
  return merged;
}

export function emptyXifanCatalog(fetchedAt: string, genres: XifanGenre[]): XifanCatalog {
  return {
    fetchedAt,
    sourceUrl: XIFAN_SOURCE_URL,
    genres,
    lists: genres.map((genre) => ({ name: genre.name, ids: [] })),
    shows: {},
    officialSite: null,
  };
}

function partnerDir(name: string): string {
  return path.join(REPO_ROOT, EDITION_PUBLIC_DIR, "data", name);
}

let hemaOverride: HemaCatalog | null | undefined;
let xifanOverride: XifanCatalog | null | undefined;
let hemaCache: { mtime: number; result: PartnerLoad<HemaCatalog> } | null = null;
let xifanCache: { mtime: number; result: PartnerLoad<XifanCatalog> } | null = null;

export function setHemaCatalog(catalog: HemaCatalog | null): void {
  hemaOverride = catalog;
  hemaCache = null;
}

export function setXifanCatalog(catalog: XifanCatalog | null): void {
  xifanOverride = catalog;
  xifanCache = null;
}

export function clearPartnerCatalogs(): void {
  hemaOverride = undefined;
  xifanOverride = undefined;
  hemaCache = null;
  xifanCache = null;
}

function readJsonCatalog<T>(file: string, sourceUrl: string, unavailable: string): PartnerLoad<T> {
  const fetchedAt = new Date().toISOString();
  if (!existsSync(file)) {
    return { ok: false, reason: "upstream_unavailable", message: unavailable, fetchedAt, sourceUrl };
  }
  try {
    const data = JSON.parse(readFileSync(file, "utf8")) as T;
    const stamped = data && typeof data === "object" ? (data as { fetchedAt?: string; sourceUrl?: string }) : null;
    return {
      ok: true,
      fetchedAt: stamped?.fetchedAt || fetchedAt,
      sourceUrl: stamped?.sourceUrl || sourceUrl,
      data,
    };
  } catch {
    return { ok: false, reason: "invalid", message: "快照文件不是 JSON", fetchedAt, sourceUrl };
  }
}

export function loadHemaCatalog(): PartnerLoad<HemaCatalog> {
  if (hemaOverride !== undefined) {
    if (hemaOverride === null) return { ok: false, reason: "upstream_unavailable", message: "河马短剧榜还没有本地快照", fetchedAt: new Date().toISOString(), sourceUrl: HEMA_SOURCE_URL };
    return { ok: true, fetchedAt: hemaOverride.fetchedAt, sourceUrl: hemaOverride.sourceUrl, data: hemaOverride };
  }
  const file = path.join(partnerDir("hema"), "catalog.json");
  const mtime = existsSync(file) ? statSync(file).mtimeMs : 0;
  if (hemaCache && hemaCache.mtime === mtime) return hemaCache.result;
  const result = readJsonCatalog<HemaCatalog>(file, HEMA_SOURCE_URL, "河马短剧榜还没有本地快照");
  hemaCache = { mtime, result };
  return result;
}

export function loadXifanCatalog(): PartnerLoad<XifanCatalog> {
  if (xifanOverride !== undefined) {
    if (xifanOverride === null) return { ok: false, reason: "upstream_unavailable", message: "西饭短剧榜还没有本地快照", fetchedAt: new Date().toISOString(), sourceUrl: XIFAN_SOURCE_URL };
    return { ok: true, fetchedAt: xifanOverride.fetchedAt, sourceUrl: xifanOverride.sourceUrl, data: xifanOverride };
  }
  const file = path.join(partnerDir("xifan"), "catalog.json");
  const mtime = existsSync(file) ? statSync(file).mtimeMs : 0;
  if (xifanCache && xifanCache.mtime === mtime) return xifanCache.result;
  const result = readJsonCatalog<XifanCatalog>(file, XIFAN_SOURCE_URL, "西饭短剧榜还没有本地快照");
  xifanCache = { mtime, result };
  return result;
}

export function hemaLibraryCategories(catalog: HemaCatalog): string[] {
  const present = new Set<string>();
  const firstSeen: string[] = [];
  for (const book of Object.values(catalog.books)) {
    for (const tag of book.tags) {
      if (present.has(tag.name)) continue;
      present.add(tag.name);
      firstSeen.push(tag.name);
    }
  }
  const ordered = catalog.genres.filter((name) => present.has(name));
  for (const name of firstSeen) if (!ordered.includes(name)) ordered.push(name);
  return ordered;
}

export function hemaBooksInCategory(catalog: HemaCatalog, category: string): HemaBook[] {
  const seen = new Set<string>();
  const ordered: HemaBook[] = [];
  const push = (book: HemaBook | undefined) => {
    if (!book || seen.has(book.bookId)) return;
    if (category && !book.tags.some((tag) => tag.name === category)) return;
    seen.add(book.bookId);
    ordered.push(book);
  };
  for (const column of catalog.columns) for (const id of column.bookIds) push(catalog.books[id]);
  for (const book of Object.values(catalog.books)) push(book);
  return ordered;
}

function pageSlice<T>(items: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(items.length / size) || 1);
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * size;
  return { page: current, pages, total: items.length, items: items.slice(start, start + size) };
}

export function hemaListPayload(catalog: HemaCatalog, col: string) {
  const columns = catalog.columns.map((column) => ({
    id: String(column.id),
    name: column.name,
    label: hemaTabLabel(column.name),
    count: column.bookIds.length,
  }));
  const selected = columns.find((column) => column.name === col || column.label === col || column.id === col) ?? columns[0];
  const source = catalog.columns.find((column) => String(column.id) === selected?.id);
  const rows = (source?.bookIds ?? []).flatMap((id) => {
    const book = catalog.books[id];
    if (!book) return [];
    return [{
      id: hemaPublicId(book.bookId),
      title: book.title,
      tags: book.tags.map((tag) => tag.name),
      cover: book.cover,
      episodes: book.episodes,
      follow: book.followCount,
    }];
  });
  return {
    ok: true as const,
    platform: "hema" as const,
    fetchedAt: catalog.fetchedAt,
    sourceUrl: catalog.sourceUrl,
    date: catalog.fetchedAt.slice(0, 10),
    prev_date: null,
    board: {
      id: "hema",
      label: selected?.label ?? "河马短剧榜",
      column: selected?.name ?? null,
      ranked: false,
      columns,
      date: catalog.fetchedAt.slice(0, 10),
      prev_date: null,
      rows,
      dropped: [],
      summary: { count: rows.length },
    },
    boardIds: [],
    empty: rows.length === 0,
  };
}

export function hemaLibraryPayload(catalog: HemaCatalog, q: string, category: string, page: number) {
  const categories = hemaLibraryCategories(catalog);
  const selected = categories.includes(category) ? category : "";
  let items = hemaBooksInCategory(catalog, selected);
  if (q) items = items.filter((book) => book.title.includes(q) || book.bookId.includes(q) || book.tags.some((tag) => tag.name.includes(q)));
  const slice = pageSlice(items, page, 40);
  return {
    ok: true as const,
    platform: "hema" as const,
    fetchedAt: catalog.fetchedAt,
    q,
    category: selected,
    categories: categories.map((name) => ({ name, count: hemaBooksInCategory(catalog, name).length })),
    ...slice,
    items: slice.items.map((book) => ({
      id: hemaPublicId(book.bookId),
      title: book.title,
      tags: book.tags.map((tag) => tag.name),
      cover: book.cover,
      follow: book.followCount,
      episodes: book.episodes,
    })),
  };
}

export function hemaDramaPayload(catalog: HemaCatalog, book: HemaBook) {
  const tags = book.tags.map((tag) => tag.name);
  const related = Object.values(catalog.books)
    .filter((other) => other.bookId !== book.bookId && other.tags.some((tag) => tags.includes(tag.name)))
    .slice(0, 6)
    .map((other) => ({ id: hemaPublicId(other.bookId), title: other.title, reason: "tag" as const, poster: other.cover }));
  return {
    id: hemaPublicId(book.bookId),
    title: book.title,
    url: officialHemaWatchUrl(book.bookId),
    watch_url: officialHemaWatchUrl(book.bookId),
    kind: null,
    meta: {
      tags,
      synopsis: book.introduction,
      cover: book.cover,
      episodes: book.episodes,
      last_seen: catalog.fetchedAt.slice(0, 10),
    },
    best_ranks: {},
    ranks: {},
    metrics: { heat: null, fav: null, like: null, rating: null },
    latest: {},
    points: [],
    credits: [book.actor, book.actress].filter((name): name is string => Boolean(name)).map((name, index) => ({
      id: `hema-credit-${index}`,
      name,
      role: null,
      portrait: null,
    })),
    related,
    platform: "hema" as const,
    date: catalog.fetchedAt.slice(0, 10),
    followCount: book.followCount,
    statusDesc: book.statusDesc,
    externalId: book.bookId,
    chapters: book.chapters ?? [],
    fields: [
      book.followCount ? { label: "关注", value: book.followCount } : null,
      book.episodes != null ? { label: "集数", value: String(book.episodes) } : null,
      book.statusDesc ? { label: "状态", value: book.statusDesc } : null,
      [book.actor, book.actress].filter(Boolean).length ? { label: "演员", value: [book.actor, book.actress].filter(Boolean).join("、") } : null,
    ].filter((row): row is { label: string; value: string } => row != null),
  };
}

function uniqueXifanLists(lists: XifanCatalog["lists"]): XifanCatalog["lists"] {
  const out: XifanCatalog["lists"] = [];
  const at = new Map<string, number>();
  for (const list of lists) {
    const found = at.get(list.name);
    if (found == null) {
      at.set(list.name, out.length);
      out.push({ name: list.name, ids: [...list.ids] });
      continue;
    }
    // The category tree repeats the same leaf. Keep the first page's source order.
  }
  return out;
}

export function xifanListPayload(catalog: XifanCatalog, genre: string, index: number | null) {
  const lists = uniqueXifanLists(catalog.lists);
  const tabs = lists.map((list, i) => ({ name: list.name, count: list.ids.length, index: i }));
  const selected = (genre ? lists.findIndex((list) => list.name === genre) : -1);
  const at = selected >= 0 ? selected : (index != null && index >= 0 && index < lists.length ? index : 0);
  const list = lists[at];
  const rows = (list?.ids ?? []).flatMap((id) => {
    const show = catalog.shows[id];
    if (!show) return [];
    return [{
      id,
      title: show.title,
      tags: show.categories.length ? show.categories : show.tags,
      cover: show.cover,
      episodes: show.total,
      heatText: show.playViewText,
      binge: show.bingeWatchNumber,
      provider: show.source,
      externalId: show.duanjuId,
    }];
  });
  return {
    ok: true as const,
    platform: "xifan" as const,
    fetchedAt: catalog.fetchedAt,
    sourceUrl: catalog.sourceUrl,
    date: catalog.fetchedAt.slice(0, 10),
    prev_date: null,
    board: {
      id: "xifan",
      label: list?.name ?? "西饭短剧榜",
      genre: list?.name ?? null,
      genreIndex: list ? at : null,
      genres: tabs,
      ranked: false,
      date: catalog.fetchedAt.slice(0, 10),
      prev_date: null,
      rows,
      dropped: [],
      summary: { count: rows.length },
    },
    boardIds: [],
    empty: rows.length === 0,
  };
}

export function xifanLibraryPayload(catalog: XifanCatalog, q: string, genre: string, page: number) {
  const names: string[] = [];
  for (const list of uniqueXifanLists(catalog.lists)) if (!names.includes(list.name)) names.push(list.name);
  const selected = names.includes(genre) ? genre : "";
  let items = xifanLibrary(catalog, selected);
  if (q) {
    items = items.filter((show) => show.title.includes(q) || show.duanjuId.includes(q) || show.source.includes(q) || show.categories.some((tag) => tag.includes(q)) || show.tags.some((tag) => tag.includes(q)));
  }
  const slice = pageSlice(items, page, 40);
  return {
    ok: true as const,
    platform: "xifan" as const,
    fetchedAt: catalog.fetchedAt,
    q,
    category: selected,
    categories: names.map((name) => ({ name, count: xifanLibrary(catalog, name).length })),
    officialSite: catalog.officialSite,
    ...slice,
    items: slice.items.map((show) => ({
      id: xifanPublicId(show.source, show.duanjuId),
      title: show.title,
      tags: show.categories.length ? show.categories : show.tags,
      cover: show.cover,
      heatText: show.playViewText,
      binge: show.bingeWatchNumber,
      provider: show.source,
      externalId: show.duanjuId,
      episodes: show.total,
    })),
  };
}

function xifanStatusLabel(value: string | null): string | null {
  if (!value) return null;
  if (value === "over") return "已完结";
  return value;
}

export function xifanDramaPayload(catalog: XifanCatalog, show: XifanShow) {
  const id = xifanPublicId(show.source, show.duanjuId);
  const tags = show.categories.length ? show.categories : show.tags;
  const related = Object.values(catalog.shows)
    .filter((other) => xifanPublicId(other.source, other.duanjuId) !== id && other.categories.some((tag) => tags.includes(tag)))
    .slice(0, 6)
    .map((other) => ({ id: xifanPublicId(other.source, other.duanjuId), title: other.title, reason: "tag" as const, poster: other.cover }));
  const watch = officialXifanWatchUrl(show.jumpUrl);
  const status = xifanStatusLabel(show.updateStatus);
  const storedBinge = (show.points ?? []).filter((point) => point.bingeWatchNumber != null && point.at);
  const points = storedBinge.length
    ? storedBinge.map((point) => ({
      date: storedBinge.length > 1 ? point.at : point.at.slice(0, 10),
      binge: point.bingeWatchNumber,
    }))
    : show.bingeWatchNumber != null
      ? [{ date: catalog.fetchedAt.slice(0, 10), binge: show.bingeWatchNumber }]
      : [];
  return {
    id,
    title: show.title,
    url: watch,
    watch_url: watch,
    kind: null,
    meta: {
      tags,
      synopsis: show.desc,
      cover: show.cover,
      episodes: show.total,
      last_seen: catalog.fetchedAt.slice(0, 10),
    },
    best_ranks: {},
    ranks: {},
    metrics: { heat: null, fav: null, like: null, rating: null },
    latest: {},
    points,
    credits: show.actors.map((name, index) => ({ id: `xifan-credit-${index}`, name, role: null, portrait: null })),
    related,
    platform: "xifan" as const,
    date: catalog.fetchedAt.slice(0, 10),
    playViewText: show.playViewText,
    bingeWatchNumber: show.bingeWatchNumber,
    provider: show.source,
    externalId: show.duanjuId,
    qualification: show.qualification,
    statusDesc: status,
    officialSite: catalog.officialSite,
    chapters: (show.episodes ?? []).map((episode) => ({
      index: episode.index,
      title: episode.title,
      likeNum: episode.likeNum,
      duration: episode.duration,
      locked: episode.unlock == null ? null : !episode.unlock,
    })),
    fields: [
      show.playViewText ? { label: "热度", value: show.playViewText } : null,
      show.bingeWatchNumber != null ? { label: "追剧", value: show.bingeWatchNumber.toLocaleString("zh-CN") } : null,
      show.total != null ? { label: "集数", value: String(show.total) } : null,
      status ? { label: "状态", value: status } : null,
      { label: "来源", value: show.source },
      { label: "剧目编号", value: show.duanjuId },
      show.qualification ? { label: "备案", value: show.qualification } : null,
    ].filter((row): row is { label: string; value: string } => row != null),
  };
}

export function xifanLibrary(catalog: XifanCatalog, genre: string): XifanShow[] {
  const seen = new Set<string>();
  const ordered: XifanShow[] = [];
  const lists = uniqueXifanLists(genre ? catalog.lists.filter((list) => list.name === genre) : catalog.lists);
  for (const list of lists) {
    for (const id of list.ids) {
      const show = catalog.shows[id];
      if (!show || seen.has(id)) continue;
      seen.add(id);
      ordered.push(show);
    }
  }
  if (!genre) {
    for (const [id, show] of Object.entries(catalog.shows)) {
      if (seen.has(id)) continue;
      seen.add(id);
      ordered.push(show);
    }
  }
  return ordered;
}
