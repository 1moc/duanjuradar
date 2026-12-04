// Build share-poster documents from already published board/journal/drama fields.
// Missing fields are omitted or marked 暂无; plot is never invented from a title.
import path from "node:path";
import { existsSync } from "node:fs";
import { config, REPO_ROOT } from "@aihot/backend/config";
import type { BoardPosterInput, PosterBlock, PosterListItem } from "@aihot/backend/media/board-poster";
import { type BoardRow } from "./types.ts";
import { badgeLabel, formatDelta, formatHeat, formatShare } from "./format.ts";
import {
  isBoardId, loadBoards, loadInsights, loadMovers, loadPotential, loadStatus, loadTags,
} from "./client.ts";
import { loadHighlights } from "./highlights.ts";
import {
  loadActor, loadDrama, loadJournal, loadLifecycle, localPoster, rankActors,
  type JournalBody, type JournalPick,
} from "./snapshot.ts";
import { EDITION_PUBLIC_DIR } from "../edition-status.ts";
import { douyinById, isDouyinCoverUrl, loadDouyinSnapshot, type DouyinSeries } from "./douyin.ts";
const BOARD_NAMES: Record<string, string> = {
  hot: "综合热播榜",
  real: "真人剧榜",
  ai: "AI 剧榜",
  comic: "漫剧榜",
};
const KIND_LABEL: Record<string, string> = { real: "真人剧", ai: "AI 剧", comic: "漫剧" };

const TOP_N = 5;

export class PosterNotFound extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PosterNotFound";
  }
}

function siteUrl(pathname: string): string {
  return `${config.siteUrl}${pathname}`;
}

function oneLine(text: string, max = 40): string {
  const t = text.replace(/\s+/g, " ").trim();
  const chars = [...t];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : t;
}

function tagsOf(tags?: string[] | null, fallback?: string[] | null): string {
  const list = (tags && tags.length ? tags : fallback) ?? [];
  return list.slice(0, 4).join(" / ");
}

function deltaText(delta: number | null | undefined): string {
  // Null is not "new on the list"; the existing formatter already uses an em dash.
  return formatDelta(delta).text;
}

function badgeText(row: Pick<BoardRow, "badge" | "status_tags">): string {
  const bits = [badgeLabel(row.badge), ...(row.status_tags ?? [])].filter(Boolean);
  return bits.length ? bits.join(" · ") : "";
}

async function officialSynopsis(id: string): Promise<string> {
  const detail = loadDrama(id);
  if (!detail.ok) return "暂无简介";
  const text = detail.data.meta.synopsis?.replace(/\s+/g, " ").trim();
  return text || "暂无简介";
}

async function remoteCover(url: string | null | undefined): Promise<string | null> {
  if (!url || !isDouyinCoverUrl(url)) return null;
  try {
    const { guardedFetch, requireOk } = await import("@aihot/backend/lib/http-fetch");
    const res = requireOk(await guardedFetch(url, { timeoutMs: 8_000, maxBytes: 2_000_000, headers: { accept: "image/*" } }), url);
    const sharp = (await import("sharp")).default;
    const jpeg = await sharp(res.body).resize(160, 214, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return null;
  }
}

async function maybeCover(id?: string | null, coverPath?: string | null): Promise<string | null> {
  if (!id && !coverPath) return null;
  const rel = coverPath?.startsWith("/boards-app/")
    ? coverPath.replace(/^\/boards-app\//, "")
    : id
      ? `assets/${id}.jpg`
      : "";
  if (!rel) return null;
  const file = path.join(REPO_ROOT, EDITION_PUBLIC_DIR, rel);
  if (!existsSync(file)) return null;
  try {
    const sharp = (await import("sharp")).default;
    const jpeg = await sharp(file).resize(160, 214, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return null;
  }
}

const NOTE = "数据来自已发布公开快照，不是实时榜。热度不是播放量。";

function journalKindLabel(kind: JournalBody["kind"]): string {
  if (kind === "day") return "日报";
  if (kind === "week") return "周报";
  if (kind === "month") return "月报";
  return "期刊";
}

function stageBanner(issue: JournalBody): PosterBlock | null {
  if (issue.kind !== "month") return null;
  const days = issue.days;
  const expected = issue.expected;
  if (days != null && expected != null && days < expected) {
    return {
      type: "banner",
      text: `阶段刊，截至 ${issue.end ?? "本期已统计日"}，已统计 ${days}/${expected} 天，不是完整月报。`,
    };
  }
  return null;
}

function pickBlocks(picks: JournalPick[]): PosterBlock[] {
  const blocks: PosterBlock[] = [];
  if (!picks.length) return blocks;
  for (const [i, pick] of picks.entries()) {
    const heading = pick.heading?.trim() || `《${pick.title}》`;
    const lines: PosterListItem = {
      kicker: `推荐 ${i + 1}／${picks.length}`,
      title: heading,
    };
    const bits: string[] = [];
    if (pick.episodes) bits.push(`${pick.episodes} 集`);
    const tagLine = tagsOf(pick.tags);
    if (tagLine) bits.push(tagLine);
    if (bits.length) lines.metrics = bits.join("　");
    blocks.push({ type: "list", items: [lines] });
    if (pick.reason?.trim()) blocks.push({ type: "para", label: "为什么选它", text: pick.reason.trim() });
    if (pick.verdict?.trim()) blocks.push({ type: "para", label: "一句话短评", text: pick.verdict.trim(), emphasis: true });
    if (pick.highlight?.trim()) blocks.push({ type: "para", label: "看点", text: pick.highlight.trim() });
    const synopsis = pick.synopsis?.replace(/\s+/g, " ").trim();
    blocks.push({ type: "para", label: "官方简介", text: synopsis || "暂无简介" });
  }
  return blocks;
}

export async function buildJournalPoster(slug: string): Promise<BoardPosterInput> {
  const safe = slug.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safe) throw new PosterNotFound("没有这一期观察");
  const result = loadJournal(safe);
  if (!result.ok) throw new PosterNotFound(result.message || "没有这一期观察");
  const issue = result.data;
  const kindLabel = journalKindLabel(issue.kind);
  const period = issue.period_label || issue.start || issue.date || safe;
  const kickerParts = [`短剧观察 · ${kindLabel}`];
  if (issue.kind === "month" && issue.days != null && issue.expected != null && issue.days < issue.expected) {
    kickerParts[0] = `短剧观察 · 阶段月报`;
  }
  const blocks: PosterBlock[] = [];
  const banner = stageBanner(issue);
  if (banner) blocks.push(banner);
  for (const [heading, text] of issue.sections ?? []) {
    if (heading && text) blocks.push({ type: "para", label: heading, text: text.trim() });
  }
  if (issue.ranking?.length) {
    blocks.push({
      type: "list",
      items: issue.ranking.slice(0, TOP_N).map((row, i) => ({
        kicker: `前${Math.min(TOP_N, issue.ranking.length)}榜况 ${i + 1}`,
        title: row[0],
        metrics: row[1],
      })),
    });
  }
  const picks = issue.picks ?? [];
  if (picks.length) {
    blocks.push({
      type: "para",
      label: "本期推荐",
      text: picks.length === 1 ? "本期有 1 部精选，按已刊内容写详细推荐，不另凑篇目。" : `本期有 ${picks.length} 部精选，按已刊内容写详细推荐，不另凑篇目。`,
    });
    blocks.push(...pickBlocks(picks));
  }
  if (issue.audience?.trim()) blocks.push({ type: "para", label: "评分记录", text: issue.audience.trim() });
  if (issue.comparison?.trim()) blocks.push({ type: "para", label: "对照", text: issue.comparison.trim() });

  const dataDate = issue.kind === "week" && issue.start && issue.end
    ? `${issue.start} 至 ${issue.end}`
    : issue.end && issue.kind === "month"
      ? (issue.days != null && issue.expected != null && issue.days < issue.expected
        ? `截至 ${issue.end}`
        : period)
      : (issue.date || issue.start || safe);

  return {
    kind: `journal-${issue.kind}`,
    key: safe,
    dataDate,
    url: siteUrl(`/boards/journal/${safe}`),
    kicker: kickerParts[0]!,
    title: issue.headline || issue.title,
    subtitle: issue.deck || issue.excerpt || null,
    blocks,
    note: NOTE,
    qrHint: "扫码打开本期观察",
    coverDataUri: await maybeCover(picks[0]?.id ?? null, issue.poster),
  };
}

export async function buildListPoster(boardId: string): Promise<BoardPosterInput> {
  if (!isBoardId(boardId)) throw new PosterNotFound("未知的榜单");
  const result = await loadBoards();
  if (!result.ok) throw new PosterNotFound(result.message || "暂时读不到榜单");
  const found = result.data.boards.find((b) => b.id === boardId);
  if (!found) throw new PosterNotFound("没有这份榜单");
  const date = found.date || result.data.date || "未公布";
  const top = found.rows.slice(0, TOP_N);
  const items: PosterListItem[] = [];
  for (const row of top) {
    const syn = oneLine(await officialSynopsis(row.id));
    const metrics = [
      `热度 ${formatHeat(row.heat)}`,
      row.fav != null ? `收藏 ${formatHeat(row.fav)}` : null,
      `名次变化 ${deltaText(row.delta)}`,
      badgeText(row),
    ].filter(Boolean).join("　");
    items.push({
      kicker: `第 ${row.rank} 名`,
      title: row.title,
      metrics,
      detail: `简介：${syn}`,
    });
  }
  const summaryBits = [
    found.summary.new_entries != null ? `新上榜 ${found.summary.new_entries}` : null,
    found.summary.back_entries != null ? `回榜 ${found.summary.back_entries}` : null,
    found.summary.dropped != null ? `掉榜 ${found.summary.dropped}` : null,
  ].filter(Boolean);
  const blocks: PosterBlock[] = [{ type: "list", items }];
  if (summaryBits.length) blocks.push({ type: "para", label: "榜况", text: summaryBits.join("，") + "。" });
  const prev = found.prev_date ? `（较 ${found.prev_date}）` : "";
  return {
    kind: `list-${boardId}`,
    key: boardId,
    dataDate: date,
    url: siteUrl(`/boards/lists/${boardId}`),
    kicker: "红果榜单 · 前 5 名",
    title: found.label,
    subtitle: `数据日期 ${date}${prev}`,
    blocks,
    note: NOTE,
    qrHint: "扫码打开本榜完整排名",
    coverDataUri: await maybeCover(top[0]?.id ?? null, top[0] ? localPoster(top[0].id) : null),
  };
}

export async function buildOverviewPoster(): Promise<BoardPosterInput> {
  const [status, insights, boards] = await Promise.all([loadStatus(), loadInsights(), loadBoards()]);
  if (!status.ok) throw new PosterNotFound(status.message || "暂时读不到榜单");
  const date = status.data.latest_date || "未公布";
  const items: PosterListItem[] = [];
  if (boards.ok) {
    for (const board of boards.data.boards) {
      const lead = board.rows[0];
      if (!lead) continue;
      const syn = oneLine(await officialSynopsis(lead.id));
      items.push({
        kicker: board.label,
        title: `第 1 名 ${lead.title}`,
        metrics: `热度 ${formatHeat(lead.heat)}　名次变化 ${deltaText(lead.delta)}`,
        detail: `简介：${syn}`,
      });
    }
  }
  const blocks: PosterBlock[] = [];
  if (items.length) blocks.push({ type: "list", items });
  const highlights = loadHighlights(date, insights.ok ? insights.data : { date, items: [] });
  for (const card of highlights.cards.slice(0, 3)) {
    if (card.text) blocks.push({ type: "para", label: card.title || "要点", text: card.text });
  }
  return {
    kind: "overview",
    key: "overview",
    dataDate: date,
    url: siteUrl("/boards"),
    kicker: "榜单总览",
    title: "红果四个官方榜当日要点",
    subtitle: `数据日期 ${date}`,
    blocks,
    note: NOTE,
    qrHint: "扫码打开榜单总览",
    coverDataUri: items.length && boards.ok ? await maybeCover(boards.data.boards[0]?.rows[0]?.id ?? null) : null,
  };
}

export async function buildMoversPoster(listId: string): Promise<BoardPosterInput> {
  const result = await loadMovers();
  if (!result.ok) throw new PosterNotFound(result.message || "暂时读不到飙升榜");
  const ids = Object.keys(result.data.lists);
  const id = result.data.lists[listId] ? listId : ids[0];
  const found = id ? result.data.lists[id] : undefined;
  if (!found) throw new PosterNotFound("没有这份飙升榜");
  const date = result.data.date || "未公布";
  const unit = found.unit || "";
  const items: PosterListItem[] = found.items.slice(0, TOP_N).map((row, i) => {
    const ranks = row.ranks
      ? Object.entries(row.ranks).map(([k, v]) => `${BOARD_NAMES[k] ?? k}第 ${v}`).join("　")
      : "";
    const why = (row.reasons ?? []).filter(Boolean).join("；");
    return {
      kicker: `第 ${i + 1} 名`,
      title: row.title,
      metrics: [
        row.value != null ? `${found.label} ${formatHeat(row.value)}${unit ? unit : ""}` : null,
        row.heat != null ? `热度 ${formatHeat(row.heat)}` : null,
        ranks,
      ].filter(Boolean).join("　"),
      detail: why || undefined,
    };
  });
  return {
    kind: `movers-${id}`,
    key: id!,
    dataDate: date,
    url: siteUrl(`/boards/movers?list=${encodeURIComponent(id!)}`),
    kicker: "飙升榜 · 前 5 名",
    title: found.label,
    subtitle: [found.desc, `数据日期 ${date}`].filter(Boolean).join(" · "),
    blocks: [{ type: "list", items }],
    note: `${NOTE}本页是统计变化，不编造剧情简介。`,
    qrHint: "扫码打开飙升榜",
    coverDataUri: await maybeCover(found.items[0]?.id ?? null),
  };
}

export async function buildPotentialPoster(): Promise<BoardPosterInput> {
  const result = await loadPotential();
  if (!result.ok) throw new PosterNotFound(result.message || "暂时读不到潜力榜");
  const date = result.data.date || "未公布";
  const items: PosterListItem[] = result.data.items.slice(0, TOP_N).map((row, i) => ({
    kicker: `第 ${i + 1} 名`,
    title: row.title,
    metrics: [
      row.score != null ? `潜力分 ${Number(row.score).toFixed(1).replace(/\.0$/, "")}` : null,
      row.rating != null ? `评分 ${row.rating}` : null,
      row.heat != null ? `热度 ${formatHeat(row.heat)}` : null,
      row.first_visible ? `首次可见 ${row.first_visible}` : null,
    ].filter(Boolean).join("　"),
    detail: (row.reasons ?? []).filter(Boolean).join("；") || undefined,
  }));
  return {
    kind: "potential",
    key: "potential",
    dataDate: date,
    url: siteUrl("/boards/potential"),
    kicker: "潜力新剧 · 前 5 名",
    title: "潜力新剧",
    subtitle: `数据日期 ${date}`,
    blocks: [{ type: "list", items }],
    note: `${NOTE}本页不编造剧情简介。`,
    qrHint: "扫码打开潜力新剧",
    coverDataUri: await maybeCover(result.data.items[0]?.id ?? null),
  };
}

export async function buildTagsPoster(boardId: string): Promise<BoardPosterInput> {
  const board = isBoardId(boardId) ? boardId : "hot";
  const result = await loadTags(board);
  if (!result.ok) throw new PosterNotFound(result.message || "暂时读不到题材数据");
  const date = result.data.date || "未公布";
  const items: PosterListItem[] = result.data.tags.slice(0, TOP_N).map((tag, i) => ({
    kicker: `第 ${i + 1} 名`,
    title: tag.tag,
    metrics: [
      `在榜 ${tag.count} 部`,
      tag.heat_share != null ? `热度占比 ${formatShare(tag.heat_share)}` : null,
      tag.momentum != null ? `动量 ${tag.momentum > 0 ? "+" : ""}${tag.momentum.toFixed(2)}` : null,
    ].filter(Boolean).join("　"),
  }));
  const blocks: PosterBlock[] = [{ type: "list", items }];
  const rising = (result.data.rising ?? []).slice(0, 3);
  if (rising.length) {
    blocks.push({
      type: "para",
      label: "升温题材",
      text: rising.map((t) => `${t.tag}（动量 ${(t.momentum ?? 0) > 0 ? "+" : ""}${(t.momentum ?? 0).toFixed(2)}）`).join("、"),
    });
  }
  const label = result.data.label || BOARD_NAMES[board] || board;
  return {
    kind: `tags-${board}`,
    key: board,
    dataDate: date,
    url: siteUrl("/boards/tags"),
    kicker: "题材分布 · 前 5",
    title: label,
    subtitle: `数据日期 ${date}${result.data.baseline_date ? `，对比 ${result.data.baseline_date}` : ""}`,
    blocks,
    note: `${NOTE}题材页是聚合统计，不编造单剧剧情。`,
    qrHint: "扫码打开题材分布",
  };
}

export async function buildStructurePoster(): Promise<BoardPosterInput> {
  const result = await loadLifecycle();
  if (!result.ok) throw new PosterNotFound(result.message || "暂时读不到结构数据");
  const data = result.data as {
    date?: string | null;
    boards?: Record<string, { label: string; age?: Array<{ bucket: string; count: number; heat_share: number }> }>;
    time_to_board?: { count?: number; median_days?: number };
    adapted?: Array<{ title: string; platform?: string; work?: string; best_rank?: number; heat?: number }>;
  };
  const date = data.date || "未公布";
  const blocks: PosterBlock[] = [];
  const hot = data.boards?.hot;
  if (hot?.age?.length) {
    blocks.push({
      type: "list",
      items: hot.age.map((b) => ({
        title: `${hot.label || "热播榜"} · ${b.bucket}`,
        metrics: `${b.count} 部　热度占比 ${formatShare(b.heat_share)}`,
      })),
    });
  }
  if (data.time_to_board?.median_days != null) {
    blocks.push({
      type: "para",
      label: "上榜速度",
      text: `有记录作品中位数 ${data.time_to_board.median_days} 天进榜${data.time_to_board.count ? `（样本 ${data.time_to_board.count} 部）` : ""}。`,
    });
  }
  const adapted = (data.adapted ?? []).slice(0, 3);
  if (adapted.length) {
    blocks.push({
      type: "list",
      items: adapted.map((row) => ({
        kicker: row.platform || "改编",
        title: row.title,
        metrics: [row.work, row.best_rank != null ? `最好名次 ${row.best_rank}` : null, row.heat != null ? `热度 ${formatHeat(row.heat)}` : null].filter(Boolean).join("　"),
      })),
    });
  }
  return {
    kind: "structure",
    key: "structure",
    dataDate: date,
    url: siteUrl("/boards/structure"),
    kicker: "榜单结构",
    title: "新剧占比与改编来源",
    subtitle: `数据日期 ${date}`,
    blocks,
    note: `${NOTE}结构页是聚合统计，不编造单剧剧情。`,
    qrHint: "扫码打开榜单结构",
  };
}

export async function buildActorsPoster(): Promise<BoardPosterInput> {
  const people = rankActors().filter((a) => a.rank != null).slice(0, TOP_N);
  if (!people.length) throw new PosterNotFound("暂时没有演员榜数据");
  const status = await loadStatus();
  const date = status.ok ? status.data.latest_date || "未公布" : "未公布";
  const items: PosterListItem[] = people.map((a) => ({
    kicker: `第 ${a.rank} 名`,
    title: a.name,
    metrics: [`热度 ${formatHeat(a.heat)}`, `在榜 ${a.listed} 部`, `作品 ${a.works} 部`, ...(a.labels ?? [])].filter(Boolean).join("　"),
    detail: a.description?.trim() ? oneLine(a.description, 60) : undefined,
  }));
  return {
    kind: "actors",
    key: "actors",
    dataDate: date,
    url: siteUrl("/boards/actors"),
    kicker: "演员榜 · 前 5 名",
    title: "演员榜",
    subtitle: `数据日期 ${date}`,
    blocks: [{ type: "list", items }],
    note: `${NOTE}演员页不编造剧情；多数条目没有个人简介则省略。`,
    qrHint: "扫码打开演员榜",
  };
}

export async function buildActorPoster(id: string): Promise<BoardPosterInput> {
  const safe = id.trim();
  if (!safe) throw new PosterNotFound("没有这位演员");
  const result = loadActor(safe);
  if (!result.ok) throw new PosterNotFound(result.message || "没有这位演员");
  const a = result.data;
  const status = await loadStatus();
  const date = status.ok ? status.data.latest_date || "未公布" : "未公布";
  const blocks: PosterBlock[] = [];
  blocks.push({
    type: "para",
    label: "数据",
    text: [`热度 ${formatHeat(a.heat)}`, `在榜 ${a.listed} 部`, `作品 ${a.works} 部`, a.rank != null ? `演员榜第 ${a.rank}` : null].filter(Boolean).join("　"),
  });
  if (a.description?.trim()) blocks.push({ type: "para", label: "简介", text: a.description.trim() });
  const roles = (a.roles ?? []).slice(0, TOP_N);
  if (roles.length) {
    blocks.push({
      type: "list",
      items: roles.map((r) => ({
        title: r.title,
        metrics: [r.roles?.filter(Boolean).join(" / "), r.heat != null ? `热度 ${formatHeat(r.heat)}` : null, r.listed ? "在榜" : null].filter(Boolean).join("　"),
      })),
    });
  }
  return {
    kind: "actor",
    key: safe.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || "actor",
    dataDate: date,
    url: siteUrl(`/boards/actors/${encodeURIComponent(safe)}`),
    kicker: "演员",
    title: a.name,
    subtitle: (a.labels ?? []).join(" / ") || null,
    blocks,
    note: `${NOTE}演员页不编造所演剧的剧情。`,
    qrHint: "扫码打开演员主页",
  };
}

function ratingLine(rating: number | null | undefined, count: number | null | undefined): string | null {
  if (rating == null) return null;
  return count != null ? `评分 ${rating}（${count.toLocaleString("zh-CN")} 人）` : `评分 ${rating}`;
}

async function buildDouyinDramaPoster(series: DouyinSeries, fetchedAt: string): Promise<BoardPosterInput> {
  const rankBits = [
    series.hot_rank != null ? `抖音最热榜第 ${series.hot_rank}` : null,
    series.new_rank != null ? `抖音最新榜第 ${series.new_rank}` : null,
  ].filter(Boolean);
  const heatBits = [
    series.play_vv != null ? `播放 ${formatHeat(series.play_vv)}` : null,
    series.collect_vv != null ? `收藏 ${formatHeat(series.collect_vv)}` : null,
    series.hot_value != null ? `热度 ${formatHeat(series.hot_value)}` : null,
    series.episodes != null ? `${series.episodes} 集` : null,
  ].filter(Boolean);
  const blocks: PosterBlock[] = [];
  if (rankBits.length) blocks.push({ type: "para", label: "排名", text: rankBits.join("　") });
  if (heatBits.length) blocks.push({ type: "para", label: "数据", text: heatBits.join("　") });
  blocks.push({ type: "para", label: "官方简介", text: series.synopsis?.replace(/\s+/g, " ").trim() || "暂无简介" });
  const date = fetchedAt.slice(0, 10);
  return {
    kind: "drama",
    key: series.id,
    dataDate: date,
    url: siteUrl(`/boards/dramas/${series.id}`),
    kicker: "短剧详情",
    title: series.title,
    subtitle: [series.account ? `账号 ${series.account}` : null, tagsOf(series.tags)].filter(Boolean).join("　") || null,
    blocks,
    note: "数据来自官方「抖音短剧榜」H5 游客接口的公开快照，不是实时榜。热度不是播放量。",
    qrHint: "扫码打开本剧详情",
    coverDataUri: await remoteCover(series.cover),
  };
}

export async function buildDramaPoster(id: string): Promise<BoardPosterInput> {
  const safe = id.replace(/[^0-9A-Za-z_-]/g, "");
  if (!safe) throw new PosterNotFound("没有这部短剧");
  const result = loadDrama(safe);
  if (!result.ok) {
    const douyin = await loadDouyinSnapshot();
    if (!douyin.ok) throw new PosterNotFound(douyin.message || "没有这部短剧");
    const series = douyinById(douyin.data, safe);
    if (!series) throw new PosterNotFound("没有这部短剧");
    return buildDouyinDramaPoster(series, douyin.fetchedAt);
  }
  const d = result.data;
  const latest = d.latest as { d_heat?: number | null; r_heat?: number | null; deltas?: Record<string, number>; age_days?: number };
  const lastPoint = d.points?.length ? d.points[d.points.length - 1] as { date?: string; rating_count?: number | null; review_count?: number | null } : undefined;
  const date = (typeof lastPoint?.date === "string" && lastPoint.date) || d.meta.last_seen || "未公布";
  const tags = tagsOf(d.meta.tags, d.meta.detail_tags);
  const kind = d.kind ? (KIND_LABEL[d.kind] ?? d.kind) : null;
  const rankBits = Object.entries(d.ranks ?? {}).map(([board, rank]) => {
    const label = BOARD_NAMES[board] ?? board;
    const delta = latest?.deltas && board in latest.deltas ? `（${deltaText(latest.deltas[board])}）` : "";
    return `${label}第 ${rank}${delta}`;
  });
  const heatBits = [
    d.metrics.heat != null ? `热度 ${formatHeat(d.metrics.heat)}` : null,
    latest?.d_heat != null ? `较上期 ${formatHeat(latest.d_heat)}` : null,
    d.metrics.fav != null ? `收藏 ${formatHeat(d.metrics.fav)}` : null,
    d.metrics.like != null ? `点赞 ${formatHeat(d.metrics.like)}` : null,
    ratingLine(d.metrics.rating, lastPoint?.rating_count ?? null),
    lastPoint?.review_count != null ? `评论 ${lastPoint.review_count.toLocaleString("zh-CN")}` : null,
    d.meta.episodes != null ? `${d.meta.episodes} 集` : null,
  ].filter(Boolean);
  const blocks: PosterBlock[] = [];
  if (rankBits.length) blocks.push({ type: "para", label: "排名", text: rankBits.join("　") });
  if (heatBits.length) blocks.push({ type: "para", label: "数据", text: heatBits.join("　") });
  const synopsis = d.meta.synopsis?.replace(/\s+/g, " ").trim();
  blocks.push({ type: "para", label: "官方简介", text: synopsis || "暂无简介" });
  const metaLine = [kind, tags, latest?.age_days != null ? `上榜 ${latest.age_days} 天` : null].filter(Boolean).join("　");
  return {
    kind: "drama",
    key: safe,
    dataDate: date,
    url: siteUrl(`/boards/dramas/${safe}`),
    kicker: "短剧详情",
    title: d.title,
    subtitle: metaLine || null,
    blocks,
    note: NOTE,
    qrHint: "扫码打开本剧详情",
    coverDataUri: await maybeCover(d.id, d.meta.cover),
  };
}

export type PosterKind =
  | "journal"
  | "list"
  | "overview"
  | "movers"
  | "potential"
  | "tags"
  | "structure"
  | "actors"
  | "actor"
  | "drama";

export async function buildSharePoster(kind: PosterKind, id = ""): Promise<BoardPosterInput> {
  switch (kind) {
    case "journal": return buildJournalPoster(id);
    case "list": return buildListPoster(id);
    case "overview": return buildOverviewPoster();
    case "movers": return buildMoversPoster(id);
    case "potential": return buildPotentialPoster();
    case "tags": return buildTagsPoster(id || "hot");
    case "structure": return buildStructurePoster();
    case "actors": return buildActorsPoster();
    case "actor": return buildActorPoster(id);
    case "drama": return buildDramaPoster(id);
    default: throw new PosterNotFound("未知的海报类型");
  }
}

