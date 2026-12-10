// Read-only short-drama charts for MCP, the agent Markdown address, and /feed/boards.xml.
// Uses the snapshots the site already publishes. It does not collect, and it does not invent
// ranks, covers, or play counts. A missing measurement stays missing.
import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { beijingDate } from "@aihot/contracts/time";
import { SITE } from "@aihot/site";
import { config } from "@aihot/backend/config";
import { escapeXml } from "@aihot/backend/lib/text";
import type { AgentAbility } from "@aihot/backend/modules";
import { serverModules } from "@aihot/backend/modules";
import { siteUrl } from "@aihot/backend/publication/links";
import { isBoardId, loadBoards } from "./client.ts";
import { isDouyinCoverUrl, loadDouyinSnapshot, type DouyinSeries, type DouyinSnapshot } from "./douyin.ts";
import { formatBeijingStamp, formatHeat } from "./format.ts";
import {
  hemaListPayload, hemaTabLabel, loadHemaCatalog, loadXifanCatalog, xifanListPayload,
  type HemaCatalog, type XifanCatalog,
} from "./partners.ts";
import { localPoster } from "./snapshot.ts";
import type { BoardRow } from "./types.ts";

export type BoardPlatform = "hongguo" | "douyin" | "hema" | "xifan";
const PLATFORMS: readonly BoardPlatform[] = ["hongguo", "douyin", "hema", "xifan"];
const DOUYIN_LISTS = ["hot", "new", "suggest", "topic"] as const;
type DouyinList = (typeof DOUYIN_LISTS)[number];
const FEED_LIMIT = 10;

export type BoardItem = { id: string; title: string; page: string } & Record<string, unknown>;

export type BoardOk = {
  ok: true;
  platform: BoardPlatform;
  list: string;
  name: string;
  ranked: boolean;
  order: "rank" | "source";
  date: string | null;
  fetchedAt: string;
  page: string;
  items: BoardItem[];
};

export type BoardMiss = {
  ok: false;
  platform: BoardPlatform;
  reason: string;
  message: string;
};

export type BoardResult = BoardOk | BoardMiss;

export type BoardQuery = {
  platform?: BoardPlatform;
  list?: string;
  topic?: string;
  genre?: string;
  limit?: number;
};

const HONGUO_NAMES: Record<string, string> = {
  hot: "红果热播榜",
  real: "真人剧热播榜",
  ai: "AI剧热播榜",
  comic: "漫剧热播榜",
};

/** Fields the chart actually has. Null, blanks, and a rank that is not a positive integer are left out. */
function present(fields: Record<string, unknown>): BoardItem {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value == null || value === "") continue;
    if (Array.isArray(value) && value.length === 0) continue;
    if (key === "rank" && !(typeof value === "number" && Number.isInteger(value) && value >= 1)) continue;
    out[key] = value;
  }
  return out as BoardItem;
}

/** Signed Douyin cover URLs expire. Site-relative posters and other https covers stay. */
function siteCover(cover: string | null | undefined): string | undefined {
  if (!cover || isDouyinCoverUrl(cover)) return undefined;
  if (cover.startsWith("/")) return siteUrl(cover);
  if (/^https:\/\//.test(cover)) return cover;
  return undefined;
}

function dramaPage(id: string): string {
  return siteUrl(`/boards/dramas/${encodeURIComponent(id)}`);
}

function boardPage(path: string): string {
  return siteUrl(path);
}

function withQuery(path: string, query: Record<string, string | null | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

function dayOf(raw: string | null | undefined, fetchedAt: string): string | null {
  if (raw && /^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const parsed = new Date(fetchedAt);
  return Number.isNaN(parsed.getTime()) ? null : beijingDate(parsed);
}

function limitOf(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isInteger(value)) return 10;
  return Math.min(30, Math.max(1, value));
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function queryFrom(args: Record<string, unknown>): BoardQuery {
  const platform = PLATFORMS.includes(args.platform as BoardPlatform) ? args.platform as BoardPlatform : "hongguo";
  return {
    platform,
    list: textOf(args.list),
    topic: textOf(args.topic),
    genre: textOf(args.genre),
    limit: limitOf(typeof args.limit === "number" ? args.limit : undefined),
  };
}

function miss(platform: BoardPlatform, reason: string, message: string): BoardMiss {
  return { ok: false, platform, reason, message };
}

function published(board: Omit<BoardOk, "ok" | "order">): BoardOk {
  return { ok: true, order: board.ranked ? "rank" : "source", ...board };
}

/**
 * The published parser stores a missing Hongguo heat as 0. This read leaves that out, so a missing
 * measurement is not reported as zero. A real zero on another field (favorites, for example) stays.
 */
function hongguoItem(row: BoardRow): BoardItem {
  return present({
    id: row.id,
    title: row.title,
    page: dramaPage(row.id),
    rank: row.rank,
    tags: row.tags,
    heat: row.heat > 0 ? row.heat : undefined,
    fav: row.fav,
    like: row.like,
    episodes: row.episodes,
    delta: row.delta,
    badge: row.badge,
    is_new: row.is_new,
    days_on: row.days_on,
    cover: siteCover(localPoster(row.id)),
  });
}

function douyinItem(series: DouyinSeries, rank: number | null): BoardItem {
  return present({
    id: series.id,
    title: series.title,
    page: dramaPage(series.id),
    rank: rank ?? undefined,
    tags: series.tags,
    heat: series.hot_value,
    play_vv: series.play_vv,
    fav: series.collect_vv,
    episodes: series.episodes,
    url: series.share_url,
  });
}

function hongguoName(id: string, label: string): string {
  if (id === "hot" && (label === "热播榜" || label === "hot" || label === "")) return "红果热播榜";
  return HONGUO_NAMES[id] && (label === id || label === "") ? HONGUO_NAMES[id] : (label || HONGUO_NAMES[id] || id);
}

async function hongguoAll(): Promise<BoardOk[] | BoardMiss> {
  const result = await loadBoards();
  if (!result.ok) return miss("hongguo", result.reason, result.message);
  return result.data.boards.map((board) => published({
    platform: "hongguo",
    list: board.id,
    name: hongguoName(board.id, board.label),
    ranked: true,
    date: dayOf(board.date ?? result.data.date, result.fetchedAt),
    fetchedAt: result.fetchedAt,
    page: boardPage(`/boards/lists/${board.id}`),
    items: board.rows.map(hongguoItem),
  }));
}

function douyinName(list: DouyinList, topic: string | null): string {
  if (list === "hot") return "抖音热剧榜";
  if (list === "new") return "抖音新剧榜";
  if (list === "suggest") return "抖音推荐榜";
  return topic ? `抖音专题·${topic}` : "抖音专题榜";
}

function douyinBoard(data: DouyinSnapshot, fetchedAt: string, list: DouyinList, topic: string | null): BoardOk | BoardMiss {
  const ranked = list === "hot" || list === "new";
  let rows: DouyinSeries[] = data.hot;
  let selected = topic;
  if (list === "new") rows = data.newest;
  if (list === "suggest") rows = data.suggestion;
  if (list === "topic") {
    const cards = data.topics.filter((card) => card.name);
    const found = selected ? cards.find((card) => card.name === selected) : cards[0];
    if (selected && !found) {
      const names = cards.map((card) => card.name).join("、") || "无";
      return miss("douyin", "not_found", `没有名为「${selected}」的抖音专题。现有：${names}。`);
    }
    if (!found) return miss("douyin", "not_found", "这份抖音快照里没有专题。");
    selected = found.name;
    rows = found.series;
  }
  const rankOf = (series: DouyinSeries) => list === "new" ? series.new_rank : series.hot_rank;
  return published({
    platform: "douyin",
    list,
    name: douyinName(list, selected),
    ranked,
    date: dayOf(null, fetchedAt),
    fetchedAt,
    page: boardPage(withQuery("/boards/lists/douyin", {
      list: list === "hot" ? null : list,
      topic: list === "topic" ? selected : null,
    })),
    items: rows.map((series) => douyinItem(series, ranked ? rankOf(series) : null)),
  });
}

async function douyinAll(): Promise<BoardOk[] | BoardMiss> {
  const snap = await loadDouyinSnapshot();
  if (!snap.ok) return miss("douyin", snap.reason, snap.message);
  const boards: BoardOk[] = [];
  for (const list of ["hot", "new", "suggest"] as const) {
    const board = douyinBoard(snap.data, snap.fetchedAt, list, null);
    if (board.ok) boards.push(board);
  }
  for (const card of snap.data.topics) {
    if (!card.name) continue;
    const board = douyinBoard(snap.data, snap.fetchedAt, "topic", card.name);
    if (board.ok) boards.push(board);
  }
  return boards;
}

function hemaName(label: string): string {
  return label.startsWith("河马") ? label : `河马${label}`;
}

function hemaBoard(catalog: HemaCatalog, column: string): BoardOk | BoardMiss {
  if (catalog.columns.length === 0) return miss("hema", "not_found", "河马快照里没有栏目。");
  if (column && !catalog.columns.some((item) => item.name === column || hemaTabLabel(item.name) === column || String(item.id) === column)) {
    const labels = catalog.columns.map((item) => hemaTabLabel(item.name)).join("、");
    return miss("hema", "not_found", `没有这个河马栏目。现有：${labels}。`);
  }
  const payload = hemaListPayload(catalog, column);
  const label = payload.board.label || "河马短剧榜";
  return published({
    platform: "hema",
    list: payload.board.column ?? (column || label),
    name: hemaName(label),
    ranked: false,
    date: dayOf(payload.date, payload.fetchedAt),
    fetchedAt: payload.fetchedAt,
    page: boardPage(withQuery("/boards/lists/hema", { col: payload.board.column })),
    items: payload.board.rows.map((row) => present({
      id: row.id,
      title: row.title,
      page: dramaPage(row.id),
      tags: row.tags,
      episodes: row.episodes,
      follow: row.follow,
      cover: siteCover(row.cover),
    })),
  });
}

function hemaAll(): BoardOk[] | BoardMiss {
  const snap = loadHemaCatalog();
  if (!snap.ok) return miss("hema", snap.reason, snap.message);
  return snap.data.columns.map((column) => hemaBoard(snap.data, column.name)).filter((board): board is BoardOk => board.ok);
}

function xifanNames(catalog: XifanCatalog): string[] {
  const names: string[] = [];
  for (const list of catalog.lists) if (list.name && !names.includes(list.name)) names.push(list.name);
  return names;
}

function xifanBoard(catalog: XifanCatalog, genre: string): BoardOk | BoardMiss {
  const names = xifanNames(catalog);
  if (genre && !names.includes(genre)) return miss("xifan", "not_found", `没有这个西饭题材。现有：${names.join("、") || "无"}。`);
  if (!genre && names.length === 0) return miss("xifan", "not_found", "西饭快照里没有题材。");
  const payload = xifanListPayload(catalog, genre, null);
  const name = payload.board.genre ?? payload.board.label;
  return published({
    platform: "xifan",
    list: name,
    name: name.startsWith("西饭") ? name : `西饭·${name}`,
    ranked: false,
    date: dayOf(payload.date, payload.fetchedAt),
    fetchedAt: payload.fetchedAt,
    page: boardPage(withQuery("/boards/lists/xifan", { genre: payload.board.genre })),
    items: payload.board.rows.map((row) => present({
      id: row.id,
      title: row.title,
      page: dramaPage(row.id),
      tags: row.tags,
      episodes: row.episodes,
      heatText: row.heatText,
      binge: row.binge,
      provider: row.provider,
      externalId: row.externalId,
      cover: siteCover(row.cover),
    })),
  });
}

function xifanAll(): BoardOk[] | BoardMiss {
  const snap = loadXifanCatalog();
  if (!snap.ok) return miss("xifan", snap.reason, snap.message);
  return xifanNames(snap.data).map((name) => xifanBoard(snap.data, name)).filter((board): board is BoardOk => board.ok);
}

async function platformBoards(platform: BoardPlatform): Promise<BoardOk[] | BoardMiss> {
  if (platform === "hongguo") return hongguoAll();
  if (platform === "douyin") return douyinAll();
  if (platform === "hema") return hemaAll();
  return xifanAll();
}

function sliceBoard(board: BoardOk | BoardMiss, limit: number | undefined): BoardResult {
  if (!board.ok) return board;
  return { ...board, items: board.items.slice(0, limitOf(limit)) };
}

export async function readBoard(args: BoardQuery | Record<string, unknown> = {}): Promise<BoardResult> {
  const query = queryFrom(args as Record<string, unknown>);
  const platform = query.platform ?? "hongguo";
  if (platform === "hema") {
    const snap = loadHemaCatalog();
    if (!snap.ok) return miss("hema", snap.reason, snap.message);
    return sliceBoard(hemaBoard(snap.data, query.list ?? ""), query.limit);
  }
  if (platform === "xifan") {
    const snap = loadXifanCatalog();
    if (!snap.ok) return miss("xifan", snap.reason, snap.message);
    return sliceBoard(xifanBoard(snap.data, query.genre ?? query.list ?? ""), query.limit);
  }
  if (platform === "douyin") {
    const snap = await loadDouyinSnapshot();
    if (!snap.ok) return miss("douyin", snap.reason, snap.message);
    const list = query.list ?? "hot";
    if (!DOUYIN_LISTS.includes(list as DouyinList)) return miss("douyin", "not_found", "没有这个抖音榜。可以用 hot（热剧榜）、new（新剧榜）、suggest（推荐榜）、topic（专题榜）。");
    return sliceBoard(douyinBoard(snap.data, snap.fetchedAt, list as DouyinList, query.topic ?? null), query.limit);
  }
  const list = query.list ?? "hot";
  if (!isBoardId(list)) return miss("hongguo", "not_found", "没有这个红果榜。可以用 hot（热播榜）、real（真人剧热播榜）、ai（AI剧热播榜）、comic（漫剧热播榜）。");
  const loaded = await hongguoAll();
  if (!Array.isArray(loaded)) return loaded;
  return sliceBoard(loaded.find((board) => board.list === list) ?? miss("hongguo", "not_found", "这份红果快照里没有这个榜。"), query.limit);
}

function metricText(item: BoardItem): string {
  const bits: string[] = [];
  if (typeof item.heat === "number") bits.push(`热度 ${formatHeat(item.heat)}`);
  if (typeof item.play_vv === "number") bits.push(`播放 ${formatHeat(item.play_vv)}`);
  if (typeof item.fav === "number") bits.push(`收藏 ${formatHeat(item.fav)}`);
  if (typeof item.follow === "string") bits.push(`关注 ${item.follow}`);
  if (typeof item.heatText === "string") bits.push(`热度 ${item.heatText}`);
  if (typeof item.binge === "number") bits.push(`追剧 ${item.binge.toLocaleString("zh-CN")}`);
  if (typeof item.episodes === "number") bits.push(`${item.episodes} 集`);
  return bits.length ? ` · ${bits.join(" · ")}` : "";
}

function boardText(result: BoardResult, via: "http" | "mcp"): string {
  if (!result.ok) {
    return [
      `# ${SITE.name} 短剧榜单`,
      "",
      result.message,
      "",
      "## 回答提示",
      "- 没有这份快照就如实说，不要用别的榜或记忆里的排名、播放量、封面填上。",
      "",
    ].join("\n");
  }
  const lines = result.items.map((item) => {
    const title = `[${item.title}](${item.page})`;
    const extra = metricText(item);
    return result.ranked && typeof item.rank === "number" ? `${item.rank}. ${title}${extra}` : `- ${title}${extra}`;
  });
  const head = [
    `# ${SITE.name} ${result.name}`,
    "",
    `数据日期：${result.date ?? "未知"}。抓取时间：${formatBeijingStamp(result.fetchedAt)}。`,
    result.ranked ? "名次是来源给出的官方名次。" : "以下按来源顺序，不是官方名次。",
    `站内页：${result.page}`,
  ];
  if (lines.length === 0) head.push("", "这一榜目前没有剧目。");
  const hints = [
    "只根据上面的剧目回答，不要补排名、播放量、热度或封面。",
    "没有名次的按来源顺序说，不要说成第几名。",
    "没写出的数字就是没有，不要当成 0。",
    "这是已发布快照，不是实时榜。",
  ];
  if (via === "http") hints.push("这个地址只返回红果热播榜前 10 部，不接受查询参数。换平台或榜单用 MCP 工具 duanjuradar_get_boards，或 GET /api/drama-boards/lists。");
  else hints.push("换平台传 platform（hongguo、douyin、hema、xifan），换榜传 list。抖音专题传 topic，西饭题材传 genre。");
  return [...head, "", ...lines, "", "## 回答提示", ...hints.map((hint) => `- ${hint}`), ""].join("\n");
}

function boardStructured(result: BoardResult): Record<string, unknown> {
  if (!result.ok) return { schemaVersion: 1, ok: false, platform: result.platform, reason: result.reason, message: result.message };
  return {
    schemaVersion: 1,
    ok: true,
    platform: result.platform,
    list: result.list,
    name: result.name,
    ranked: result.ranked,
    order: result.order,
    date: result.date,
    fetchedAt: result.fetchedAt,
    page: result.page,
    items: result.items,
  };
}

export const BOARDS_INPUT = z.strictObject({
  platform: z.enum(["hongguo", "douyin", "hema", "xifan"]).default("hongguo").describe("hongguo (default), douyin, hema, or xifan."),
  list: z.string().min(1).max(80).optional().describe("Hongguo: hot (default), real, ai, comic. Douyin: hot (default), new, suggest, topic. Hema: a public column name; omit for the first column. Xifan: a genre when genre is omitted."),
  topic: z.string().min(1).max(80).optional().describe("Douyin topic name when list is topic. Omit for the first topic."),
  genre: z.string().min(1).max(80).optional().describe("Xifan genre. Omit for the first genre."),
  limit: z.number().int().min(1).max(30).default(10).describe("Maximum dramas, from 1 to 30. Defaults to 10."),
});

export const boardsAbility: AgentAbility = {
  path: "/boards",
  title: "短剧榜单",
  ask: "当前短剧榜单（这个地址是红果热播榜前 10 部；抖音、河马、西饭和其它榜用 MCP 工具参数，或 /api/drama-boards/lists）",
  answer: async () => boardText(await readBoard({}), "http"),
  etagPrefix: "agent-boards",
  cacheControl: "public, max-age=60, must-revalidate",
  mcp: {
    tool: "get_boards",
    use: "for current short-drama charts",
    description: "Read the short-drama charts already published on this site. Do not collect, and do not invent ranks, covers, or play counts. platform defaults to hongguo (hot, real, ai, comic). douyin list is hot, new, suggest, or topic (pass topic for a topic name). hema list is a public column. xifan genre is a leaf genre. Hongguo and Douyin hot/new keep official ranks. Douyin suggest and topic, plus Hema and Xifan, are source order and must not be given ranks. Missing metrics are omitted, never reported as 0. Douyin cover URLs are signed and are not returned.",
    input: BOARDS_INPUT,
    run: async (args) => {
      const result = await readBoard(args);
      return { text: boardText(result, "mcp"), structured: boardStructured(result) };
    },
  },
};

const AUTHOR = `noreply@${new URL(config.siteUrl).hostname}`;

function cdata(value: string): string {
  return `<![CDATA[${value.replace(/]]>/g, "]]]]><![CDATA[>").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")}]]>`;
}

function guidKey(board: BoardOk): string {
  if (board.platform === "douyin" && board.list === "topic") return `topic-${board.name.replace(/^抖音专题·/, "")}`;
  return board.list;
}

function feedItem(board: BoardOk, total: number, guid: string): string {
  const shown = board.items.slice(0, FEED_LIMIT);
  const date = board.date ?? "undated";
  const note = board.ranked ? "名次是来源给出的官方名次。" : "以下按来源顺序，不是官方名次。";
  const more = total > FEED_LIMIT ? `<p>这一榜共 ${total} 部，这里列出前 ${FEED_LIMIT} 部。</p>` : "";
  const rows = shown.map((item) => {
    const link = `<a href="${escapeXml(String(item.page))}">${escapeXml(item.title)}</a>`;
    const extra = escapeXml(metricText(item));
    const label = board.ranked && typeof item.rank === "number" ? `第 ${item.rank} 名 ${link}` : link;
    return `<li>${label}${extra}</li>`;
  }).join("");
  const description = [
    `<p>${escapeXml(board.name)} · 数据日期 ${escapeXml(date)} · 抓取时间 ${escapeXml(formatBeijingStamp(board.fetchedAt))}</p>`,
    `<p>${escapeXml(note)}</p>`,
    more,
    rows ? `<ul>${rows}</ul>` : "<p>这一榜目前没有剧目。</p>",
    `<p>via ${escapeXml(SITE.name)} · <a href="${escapeXml(board.page)}">${escapeXml(board.page)}</a></p>`,
  ].join("\n");
  const when = new Date(board.fetchedAt);
  const pubDate = Number.isNaN(when.getTime()) ? "" : `\n      <pubDate>${when.toUTCString()}</pubDate>`;
  return `    <item>
      <title>${cdata(`${SITE.name} ${board.name} · ${date}`)}</title>
      <link>${escapeXml(board.page)}</link>
      <description>${cdata(description)}</description>${pubDate}
      <guid isPermaLink="false">${escapeXml(guid)}</guid>
      <author>${escapeXml(AUTHOR)} (${escapeXml(SITE.name)})</author>
    </item>`;
}

/** One item per platform board per data date. A later fetch on the same date keeps the same guid. */
export async function boardsFeedXml(): Promise<string> {
  const loaded = await Promise.all(PLATFORMS.map((platform) => platformBoards(platform)));
  const seen = new Set<string>();
  const items: string[] = [];
  for (const group of loaded) {
    if (!Array.isArray(group)) continue;
    for (const board of group) {
      if (board.items.length === 0) continue;
      const date = board.date ?? "undated";
      let guid = `${board.platform}-${guidKey(board)}-${date}`;
      if (seen.has(guid)) {
        let n = 2;
        while (seen.has(`${guid}-${n}`)) n += 1;
        guid = `${guid}-${n}`;
      }
      seen.add(guid);
      items.push(feedItem(board, board.items.length, guid));
    }
  }
  const self = siteUrl("/feed/boards.xml");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(`${SITE.name} — 短剧榜单`)}</title>
    <link>${escapeXml(siteUrl("/boards"))}</link>
    <description>${escapeXml("每个平台每个榜单每天一条，正文列出前 10 部。红果热播榜和抖音热剧榜、新剧榜保留官方名次；抖音推荐榜、专题榜以及河马、西饭按来源顺序，不编名次。读的是已发布快照，不是实时榜。")}</description>
    <language>zh-CN</language>
    <atom:link href="${escapeXml(self)}" rel="self" type="application/rss+xml" />
    <ttl>30</ttl>
    <generator>${escapeXml(`${SITE.name} (${siteUrl("/agent")})`)}</generator>
${items.join("\n")}
  </channel>
</rss>
`;
}

function weakEtag(body: string): string {
  return `W/"boards-${createHash("sha256").update(body).digest("hex").slice(0, 16)}"`;
}

function etagMatches(header: string | string[] | undefined, etag: string): boolean {
  const value = Array.isArray(header) ? header.join(",") : header;
  if (!value) return false;
  const strip = (token: string) => token.trim().replace(/^W\//, "");
  return value.split(",").some((token) => token.trim() === "*" || strip(token) === strip(etag));
}

export function registerBoardsFeed(app: FastifyInstance): void {
  app.options("/feed/boards.xml", async (_req, reply) => reply.code(204).header("Allow", "GET, HEAD, OPTIONS").send());
  app.get("/feed/boards.xml", async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      const xml = await boardsFeedXml();
      for (const module of serverModules()) module.on?.exitServed?.("rss", req);
      const etag = weakEtag(xml);
      const cache = "public, max-age=300, s-maxage=300, must-revalidate";
      reply.header("ETag", etag).header("Cache-Control", cache).header("Vary", "Accept-Encoding");
      if (etagMatches(req.headers["if-none-match"], etag)) return reply.code(304).send();
      return reply.type("application/rss+xml; charset=utf-8").send(xml);
    } catch (error) {
      req.log.error({ err: error }, "boards feed error");
      return reply.code(503).header("Retry-After", "60").header("Cache-Control", "no-store").type("text/plain; charset=utf-8").send("Feed temporarily unavailable");
    }
  });
}
