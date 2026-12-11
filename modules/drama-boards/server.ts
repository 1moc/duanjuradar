import { defineServerModule } from "@aihot/backend/modules";
import { ATTRIBUTION } from "./backend/format.ts";
import {
  isBoardId, loadBoards, loadInsights, loadMovers, loadPotential, loadStatus, loadTags,
} from "./backend/client.ts";
import { DEFAULT_SOURCE, type LoadResult } from "./backend/types.ts";
import { registerBoardPosterRoutes } from "./backend/share-poster-http.ts";
import { loadHighlights } from "./backend/highlights.ts";
import {
  aboutPayload, dramaHasSubstance, journalSlugForDate, listJournal, loadActor, loadCatalog, loadDrama, loadExports, loadJournal, loadLifecycle, localPoster, rankActors,
} from "./backend/snapshot.ts";
import { douyinById, douyinTrendPoints, loadDouyinSnapshot, matchDramaTitle, type DouyinSeries } from "./backend/douyin.ts";
import {
  hemaDramaPayload, hemaLibraryPayload, hemaListPayload, loadHemaCatalog, loadXifanCatalog, parsePartnerId,
  xifanDramaPayload, xifanLibraryPayload, xifanListPayload,
} from "./backend/partners.ts";
import { LPP_SOURCE_URL, lppAboutPlatform, lppDownloadBody, lppDownloadFiles, lppDramaPayload, lppLibraryPayload, lppListPayload, lppOverviewPayload, loadLppdj, parseLppCategory, parseLppCycle, parseLppId, parseLppList } from "./backend/lppdj.ts";
import { beijingDate } from "@aihot/contracts/time";
import { siteUrl } from "@aihot/backend/publication/links";
import { boardsAbility, registerBoardsFeed } from "./backend/agent-boards.ts";


function coverize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(coverize);
  if (value && typeof value === "object") {
    const input = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input)) out[key] = coverize(val);
    if (typeof input.id === "string" && typeof input.title === "string") out.cover = localPoster(input.id);
    return out;
  }
  return value;
}

function enrichTag<T extends { top?: Array<{ id: string; title: string }> }>(tag: T): T {
  const top = (tag.top ?? []).map((item) => ({ ...item, cover: localPoster(item.id) }));
  return { ...tag, top };
}

function send<T>(result: LoadResult<T>, extra?: Record<string, unknown>) {
  const cache = result.ok ? "public, max-age=60, s-maxage=120" : "public, max-age=30";
  return { cache, body: { ...result, attribution: ATTRIBUTION, source: DEFAULT_SOURCE, ...extra } };
}

export default defineServerModule({
  name: "drama-boards",
  http(app) {
    registerBoardPosterRoutes(app);
    registerBoardsFeed(app);
    app.get("/api/drama-boards/overview", async (_req, reply) => {
      const [status, insights, boards] = await Promise.all([loadStatus(), loadInsights(), loadBoards()]);
      if (!status.ok) {
        const { cache, body } = send(status);
        return reply.header("cache-control", cache).send(body);
      }
      const summaries = boards.ok
        ? boards.data.boards.map((b) => ({
            id: b.id, label: b.label, date: b.date, count: b.rows.length || b.summary.count,
            summary: b.summary, lead: b.rows.slice(0, 5),
          }))
        : [];
      const empty = boards.ok && summaries.every((s) => s.count === 0);
      const payload = {
        ok: true as const,
        fetchedAt: status.fetchedAt,
        sourceUrl: status.sourceUrl,
        status: status.data,
        insights: insights.ok ? insights.data : { date: status.data.latest_date, items: [] as { text: string }[] },
        insightsUnavailable: !insights.ok,
        boardsUnavailable: !boards.ok,
        empty,
        summaries: summaries.map((s) => ({
          ...s,
          lead: s.lead.map((row) => ({ ...row, cover: localPoster(row.id) })),
        })),
        highlights: loadHighlights(status.data.latest_date, insights.ok ? insights.data : { date: status.data.latest_date, items: [] }),
        douyin: await douyinLead(),
        journalSlug: journalSlugForDate(status.data.latest_date),
        attribution: ATTRIBUTION,
        source: DEFAULT_SOURCE,
      };
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send(payload);
    });

    app.get("/api/drama-boards/lppdj/overview", async (_req, reply) => {
      const snap = await loadLppdj();
      if (!snap.ok) return reply.header("cache-control", "public, max-age=30").send({ ...snap, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ...lppOverviewPayload(snap.data), attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/lists", async (req, reply) => {
      const board = String((req.query as { board?: string }).board || "hot");
      if (board === "douyin") return replyDouyinList(req, reply);
      if (board === "hema" || board === "xifan") return replyPartnerList(reply, board, req.query as { col?: string; genre?: string; i?: string });
      if (board === "lppdj") return replyLppList(reply, req.query as { list?: string; cycle?: string; cat?: string });
      if (!isBoardId(board)) return reply.code(400).send({ ok: false, reason: "not_found", message: "未知的榜单" });
      const result = await loadBoards();
      if (!result.ok) {
        const { cache, body } = send(result);
        return reply.header("cache-control", cache).send(body);
      }
      const found = result.data.boards.find((b) => b.id === board);
      if (!found) return reply.code(404).send({ ok: false, reason: "not_found", message: "没有这份榜单", fetchedAt: result.fetchedAt, sourceUrl: result.sourceUrl, attribution: ATTRIBUTION });
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, fetchedAt: result.fetchedAt, sourceUrl: result.sourceUrl,
        date: result.data.date, prev_date: result.data.prev_date,
        board: { ...found, rows: found.rows.map((row) => ({ ...row, cover: localPoster(row.id) })) },
        boardIds: result.data.boards.map((b) => ({ id: b.id, label: b.label, count: b.rows.length || b.summary.count })),
        empty: found.rows.length === 0,
        attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/movers", async (req, reply) => {
      const list = String((req.query as { list?: string }).list || "fav");
      const result = await loadMovers();
      if (!result.ok) {
        const { cache, body } = send(result);
        return reply.header("cache-control", cache).send(body);
      }
      const ids = Object.keys(result.data.lists);
      const id = result.data.lists[list] ? list : ids[0];
      const found = id ? result.data.lists[id] : undefined;
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, fetchedAt: result.fetchedAt, sourceUrl: result.sourceUrl,
        date: result.data.date, prev_date: result.data.prev_date, gap: result.data.gap,
        listId: id ?? list,
        list: found ? { ...found, items: found.items.map((row) => ({ ...row, cover: localPoster(row.id) })) } : { label: list, items: [] },
        listIds: ids.map((k) => ({ id: k, label: result.data.lists[k]!.label, count: result.data.lists[k]!.items.length })),
        empty: !found || found.items.length === 0,
        attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/potential", async (_req, reply) => {
      const result = await loadPotential();
      if (!result.ok) {
        const { cache, body } = send(result);
        return reply.header("cache-control", cache).send(body);
      }
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, fetchedAt: result.fetchedAt, sourceUrl: result.sourceUrl,
        ...result.data,
        items: result.data.items.map((row) => ({ ...row, cover: localPoster(row.id) })),
        empty: result.data.items.length === 0,
        attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/tags", async (req, reply) => {
      const board = String((req.query as { board?: string }).board || "hot");
      const result = await loadTags(isBoardId(board) ? board : "hot");
      if (!result.ok) {
        const { cache, body } = send(result);
        return reply.header("cache-control", cache).send(body);
      }
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, fetchedAt: result.fetchedAt, sourceUrl: result.sourceUrl,
        board, ...result.data,
        tags: result.data.tags.map(enrichTag),
        rising: (result.data.rising ?? []).map(enrichTag),
        falling: (result.data.falling ?? []).map(enrichTag),
        empty: result.data.tags.length === 0,
        attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/library", async (req, reply) => {
      const q = String((req.query as { q?: string }).q || "").trim().slice(0, 80);
      const page = Math.max(1, Number((req.query as { page?: string }).page) || 1);
      const platform = String((req.query as { platform?: string }).platform || "");
      if (platform === "douyin") return replyDouyinLibrary(reply, q, page);
      if (platform === "lppdj") return replyLppLibrary(reply, q, String((req.query as { cat?: string }).cat || ""), page);
      if (platform === "hema" || platform === "xifan") {
        return replyPartnerLibrary(reply, platform, q, String((req.query as { cat?: string }).cat || ""), page);
      }
      const size = 40;
      let items = loadCatalog();
      if (q) items = items.filter((d) => d.title.includes(q) || d.tags.some((t) => t.includes(q)) || d.id.includes(q));
      const start = (page - 1) * size;
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, q, page, size, total: items.length, pages: Math.max(1, Math.ceil(items.length / size)),
        items: items.slice(start, start + size),
        attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/dramas/:id", async (req, reply) => {
      const id = String((req.params as { id: string }).id || "").slice(0, 160);
      const lppId = parseLppId(id);
      if (lppId) return replyLppDrama(reply, lppId);
      const partner = parsePartnerId(id);
      if (partner) return replyPartnerDrama(reply, partner);
      const result = loadDrama(id);
      if (result.ok) {
        const douyin = await loadDouyinSnapshot();
        const counterpart = douyin.ok ? matchDramaTitle(result.data.title, douyin.data.library) : null;
        return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
          ok: true, fetchedAt: result.fetchedAt, sourceUrl: result.sourceUrl, ...result.data,
          platform: "hongguo",
          counterpart: counterpart ? { id: counterpart.id, title: counterpart.title } : null,
          attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
        });
      }
      const douyin = await loadDouyinSnapshot();
      if (douyin.ok) {
        const series = douyinById(douyin.data, id);
        if (!series) {
          const { cache, body } = send(result);
          return reply.header("cache-control", cache).status(404).send(body);
        }
        const counterpart = matchDramaTitle(series.title, loadCatalog());
        return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
          ok: true,
          fetchedAt: douyin.fetchedAt,
          sourceUrl: douyin.sourceUrl,
          ...douyinDramaPayload(series),
          platform: "douyin",
          counterpart: counterpart ? { id: counterpart.id, title: counterpart.title } : null,
          attribution: ATTRIBUTION,
          source: DEFAULT_SOURCE,
        });
      }
      return reply.code(503).header("cache-control", "public, max-age=30").send({
        ok: false, reason: douyin.reason, message: douyin.message, fetchedAt: douyin.fetchedAt, sourceUrl: douyin.sourceUrl,
        attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/actors", async (_req, reply) => {
      const items = rankActors().filter((p) => p.rank != null).slice(0, 200);
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, items, empty: items.length === 0, attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/actors/:id", async (req, reply) => {
      const id = String((req.params as { id: string }).id || "").slice(0, 80);
      const result = loadActor(id);
      if (!result.ok) {
        const { cache, body } = send(result);
        return reply.header("cache-control", cache).status(result.reason === "not_found" ? 404 : 200).send(body);
      }
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, fetchedAt: result.fetchedAt, sourceUrl: result.sourceUrl, ...result.data,
        attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/structure", async (_req, reply) => {
      const result = loadLifecycle();
      if (!result.ok) {
        const { cache, body } = send(result);
        return reply.header("cache-control", cache).send(body);
      }
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, fetchedAt: result.fetchedAt, sourceUrl: result.sourceUrl, ...((coverize(result.data) ?? {}) as Record<string, unknown>),
        attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/douyin/boards", async (_req, reply) => replyDouyinBoards(reply));

    app.get("/api/drama-boards/journal", async (_req, reply) => {
      const issues = listJournal();
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, issues, empty: issues.length === 0, attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/journal/:slug", async (req, reply) => {
      const slug = String((req.params as { slug: string }).slug || "");
      const result = loadJournal(slug);
      if (!result.ok) {
        const { cache, body } = send(result);
        return reply.header("cache-control", cache).status(result.reason === "not_found" ? 404 : 200).send(body);
      }
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, fetchedAt: result.fetchedAt, sourceUrl: result.sourceUrl, ...result.data,
        attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/downloads", async (_req, reply) => {
      const result = loadExports();
      await loadLppdj();
      const lppFiles = lppDownloadFiles();
      if (!result.ok) {
        if (lppFiles.length === 0) {
          const { cache, body } = send(result);
          return reply.header("cache-control", cache).send(body);
        }
        return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
          ok: true, fetchedAt: new Date().toISOString(), sourceUrl: LPP_SOURCE_URL, date: null, files: lppFiles,
          attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
        });
      }
      return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
        ok: true, fetchedAt: result.fetchedAt, sourceUrl: result.sourceUrl,
        date: result.data.date, files: [...result.data.files, ...lppFiles],
        attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
      });
    });

    app.get("/api/drama-boards/lppdj/files/:name", async (req, reply) => {
      const name = String((req.params as { name?: string }).name || "");
      await loadLppdj();
      const file = lppDownloadBody(name);
      if (!file) return reply.code(404).header("cache-control", "no-store").send({ ok: false, reason: "not_found", message: "没有这份绿泡泡文件" });
      return reply
        .header("cache-control", "public, max-age=60")
        .header("content-disposition", `attachment; filename="${file.filename}"`)
        .type("application/json; charset=utf-8")
        .send(file.body);
    });

    app.get("/api/drama-boards/about", async (_req, reply) => {
      const about = aboutPayload();
      const lpp = lppAboutPlatform(await loadLppdj());
      return reply.header("cache-control", "public, max-age=300, s-maxage=300").send({ ...about, platforms: [...about.platforms, lpp] });
    });
  },
  sitemap: {
    entries: async () => {
      const extras = [
        { loc: "/boards", changefreq: "daily" as const, priority: 0.7 },
        { loc: "/boards/lists", changefreq: "daily" as const, priority: 0.6 },
        { loc: "/boards/lists/hot", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/lists/real", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/lists/ai", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/lists/comic", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/lists/douyin", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/library/douyin", changefreq: "daily" as const, priority: 0.4 },
        { loc: "/boards/lists/hema", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/lists/xifan", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/library/hema", changefreq: "daily" as const, priority: 0.4 },
        { loc: "/boards/library/xifan", changefreq: "daily" as const, priority: 0.4 },
        { loc: "/boards/lppdj", changefreq: "daily" as const, priority: 0.6 },
        { loc: "/boards/lists/lppdj", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/library/lppdj", changefreq: "daily" as const, priority: 0.4 },
        { loc: "/boards/journal/archive", changefreq: "daily" as const, priority: 0.4 },
        { loc: "/boards/actors", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/movers", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/potential", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/tags", changefreq: "daily" as const, priority: 0.5 },
        { loc: "/boards/structure", changefreq: "weekly" as const, priority: 0.4 },
        { loc: "/boards/library", changefreq: "daily" as const, priority: 0.4 },
        { loc: "/boards/downloads", changefreq: "weekly" as const, priority: 0.3 },
        { loc: "/boards/about", changefreq: "monthly" as const, priority: 0.3 },
      ];
      const dramas = loadCatalog().flatMap((d) => {
        const detail = loadDrama(d.id);
        if (!detail.ok || !dramaHasSubstance(detail.data)) return [];
        return [{ loc: `/boards/dramas/${d.id}`, changefreq: "weekly" as const, priority: 0.3 }];
      });
      const actors = rankActors().filter((a) => a.rank != null).slice(0, 200).map((a) => ({ loc: `/boards/actors/${a.id}`, changefreq: "weekly" as const, priority: 0.3 }));
      const journal = listJournal().map((j) => ({ loc: `/boards/journal/${j.slug}`, changefreq: "weekly" as const, priority: 0.3 }));
      return [...extras, ...dramas, ...actors, ...journal];
    },
  },
  llms: () => ({
    pages: [
      "/boards 短剧榜单总览（公开快照数据，不是实时排行）",
      "/boards/lists 红果四个官方榜",
      "/boards/lists/douyin 抖音短剧榜：新剧榜、热剧榜、推荐榜、专题榜（热剧榜与新剧榜保留官方名次；推荐榜和专题榜按官方顺序、不编排名）",
      "/boards/lists/hema 河马短剧榜：推荐榜、短剧精选、最新短剧，来源顺序，不编官方热度名次",
      "/boards/lists/xifan 西饭短剧榜：按来源叶子题材分列，保留 source 与 duanjuId，不编官方名次",
      "/boards/library/douyin 抖音剧库（推荐首屏与专题去重，不是全平台剧库）",
      "/boards/library/hema 河马剧库（已抓取剧目，按来源题材）",
      "/boards/library/xifan 西饭剧库（已抓取剧目，按叶子题材，保留 source 与 duanjuId）",
      "/boards/lists/lppdj 绿泡泡短剧榜：日榜、周榜、月榜，再分全部、真人、AI，取已采集的最新一期第 1–30 名",
      "/boards/library/lppdj 绿泡泡短剧库（catalog 全部剧目）",
      "/boards/actors 演员榜",
      "/boards/movers 飙升与下滑",
      "/boards/potential 潜力新剧",
      "/boards/tags 题材冷热",
      "/boards/structure 内容结构",
      "/boards/library 剧集库",
      "/boards/journal 观察期刊《短剧观察》",
      "/boards/downloads 数据下载",
      "/api/drama-boards/overview 已发布分析 JSON 的接口（不是默认页面数据）",
      "/feed/boards.xml 短剧榜单 RSS：每个平台每个榜单每天一条，正文为前 10 部；不排名的榜按来源顺序",
    ],
    api: [
      `- [公开 API · 短剧榜单](${siteUrl("/api/drama-boards/lists")}): 已发布的红果、抖音、河马、西饭榜单，以及打开页面时读取的绿泡泡热榜。board=hot|real|ai|comic|douyin|hema|xifan|lppdj；抖音再加 list=hot|new|suggest|topic 和 topic，河马加 col，西饭加 genre，绿泡泡加 cycle=day|week|month 和 cat=0|1|2。路径不是 /api/v1，也不在 openapi-v1.json。缺失指标保持缺失；推荐榜、专题榜、河马和西饭不排名。`,
    ],
  }),
  agent: {
    abilities: [boardsAbility],
    pages: [
      { ask: "红果短剧官方榜单最近一天的情况", where: "/boards" },
      { ask: "抖音热剧榜现在有哪些剧", where: "/boards/lists/douyin" },
      { ask: "河马短剧推荐榜有哪些剧", where: "/boards/lists/hema" },
      { ask: "西饭短剧都市题材有哪些剧", where: "/boards/lists/xifan" },
      { ask: "绿泡泡短剧榜今天有哪些剧", where: "/boards/lists/lppdj" },
      { ask: "抖音推荐榜现在有哪些剧", where: "/boards/lists/douyin?list=suggest" },
      { ask: "抖音分类现在有哪些专题", where: "/boards/lists/douyin?list=topic" },
    ],
  },
});

function douyinUnranked(series: DouyinSeries) {
  return {
    id: series.id,
    title: series.title,
    play_vv: series.play_vv,
    fav: series.collect_vv,
    heat: series.hot_value,
    tags: series.tags,
    cover: series.cover,
    episodes: series.episodes,
  };
}

function douyinPublic(series: DouyinSeries, rank: number | null) {
  return {
    id: series.id,
    rank: rank ?? 0,
    title: series.title,
    heat: series.hot_value ?? undefined,
    play_vv: series.play_vv,
    fav: series.collect_vv ?? undefined,
    tags: series.tags,
    cover: series.cover,
    episodes: series.episodes,
  };
}

function douyinDramaPayload(series: DouyinSeries) {
  return {
    id: series.id,
    title: series.title,
    url: series.share_url,
    watch_url: series.share_url,
    kind: null,
    account: series.account,
    play_vv: series.play_vv,
    hot_rank: series.hot_rank,
    new_rank: series.new_rank,
    meta: {
      tags: series.tags,
      synopsis: series.synopsis,
      cover: series.cover,
      episodes: series.episodes,
    },
    best_ranks: {},
    ranks: {},
    metrics: { heat: series.hot_value, fav: series.collect_vv, like: null, rating: null },
    latest: {},
    points: douyinTrendPoints(series),
    credits: [],
    related: [],
  };
}

async function douyinLead() {
  const snap = await loadDouyinSnapshot();
  if (!snap.ok) return null;
  return {
    fetchedAt: snap.fetchedAt,
    date: beijingDate(new Date(snap.fetchedAt)),
    count: snap.data.hot.length,
    lead: snap.data.hot.slice(0, 5).map((row) => douyinPublic(row, row.hot_rank)),
  };
}

type DouyinListKind = "hot" | "new" | "suggest" | "topic";

function douyinListKind(raw: string): DouyinListKind {
  if (raw === "new" || raw === "suggest" || raw === "topic") return raw;
  return "hot";
}

async function replyDouyinList(req: { query: unknown }, reply: { header: (k: string, v: string) => { send: (b: unknown) => unknown }; send: (b: unknown) => unknown }) {
  const query = req.query as { list?: string; topic?: string; i?: string };
  const list = douyinListKind(String(query.list || ""));
  const snap = await loadDouyinSnapshot();
  if (!snap.ok) {
    return reply.header("cache-control", "public, max-age=30").send({ ...snap, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
  }
  const cards = snap.data.topics;
  const requested = String(query.topic || "");
  const index = Number(query.i);
  const selected = list === "topic"
    ? (cards.find((card) => card.name !== "" && card.name === requested)
      ?? (Number.isInteger(index) && index >= 0 && index < cards.length ? cards[index] : undefined)
      ?? cards[0]
      ?? null)
    : null;
  const rows = list === "new" ? snap.data.newest
    : list === "suggest" ? snap.data.suggestion
    : list === "topic" ? (selected?.series ?? [])
    : snap.data.hot;
  const ranked = list === "hot" || list === "new";
  const label = list === "new" ? "新剧榜"
    : list === "suggest" ? "推荐榜"
    : list === "topic" ? (selected?.name || "专题榜")
    : "热剧榜";
  const date = beijingDate(new Date(snap.fetchedAt));
  return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
    ok: true,
    platform: "douyin",
    fetchedAt: snap.fetchedAt,
    sourceUrl: snap.sourceUrl,
    date,
    prev_date: null,
    board: {
      id: "douyin",
      label,
      list,
      ranked,
      topic: selected?.name ?? null,
      topicIndex: selected == null ? null : cards.indexOf(selected),
      topics: list === "topic" ? cards.map((card, i) => ({ name: card.name, count: card.series.length, index: i })) : [],
      date,
      prev_date: null,
      rows: rows.map((row) => ranked ? douyinPublic(row, list === "new" ? row.new_rank : row.hot_rank) : douyinUnranked(row)),
      dropped: [],
      summary: { count: rows.length },
    },
    boardIds: [],
    empty: rows.length === 0,
    attribution: ATTRIBUTION,
    source: DEFAULT_SOURCE,
  });
}

async function replyDouyinBoards(reply: { header: (k: string, v: string) => { send: (b: unknown) => unknown } }) {
  const snap = await loadDouyinSnapshot();
  if (!snap.ok) {
    return reply.header("cache-control", "public, max-age=30").send({ ...snap, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
  }
  const date = beijingDate(new Date(snap.fetchedAt));
  return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
    ok: true,
    platform: "douyin",
    fetchedAt: snap.fetchedAt,
    sourceUrl: snap.sourceUrl,
    date,
    suggestion: snap.data.suggestion.map(douyinUnranked),
    topics: snap.data.topics.map((card) => ({ name: card.name, series: card.series.map(douyinUnranked) })),
    attribution: ATTRIBUTION,
    source: DEFAULT_SOURCE,
  });
}

function replyPartnerList(reply: { header: (k: string, v: string) => { send: (b: unknown) => unknown } }, board: "hema" | "xifan", query: { col?: string; genre?: string; i?: string }) {
  if (board === "hema") {
    const snap = loadHemaCatalog();
    if (!snap.ok) return reply.header("cache-control", "public, max-age=30").send({ ...snap, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
    return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
      ...hemaListPayload(snap.data, String(query.col || "")),
      attribution: ATTRIBUTION,
      source: DEFAULT_SOURCE,
    });
  }
  const snap = loadXifanCatalog();
  if (!snap.ok) return reply.header("cache-control", "public, max-age=30").send({ ...snap, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
  const index = Number(query.i);
  return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
    ...xifanListPayload(snap.data, String(query.genre || ""), Number.isInteger(index) ? index : null),
    attribution: ATTRIBUTION,
    source: DEFAULT_SOURCE,
  });
}

function replyPartnerLibrary(reply: { header: (k: string, v: string) => { send: (b: unknown) => unknown } }, platform: "hema" | "xifan", q: string, category: string, page: number) {
  if (platform === "hema") {
    const snap = loadHemaCatalog();
    if (!snap.ok) return reply.header("cache-control", "public, max-age=30").send({ ...snap, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
    return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({ ...hemaLibraryPayload(snap.data, q, category, page), attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
  }
  const snap = loadXifanCatalog();
  if (!snap.ok) return reply.header("cache-control", "public, max-age=30").send({ ...snap, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
  return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({ ...xifanLibraryPayload(snap.data, q, category, page), attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
}

function replyPartnerDrama(reply: { header: (k: string, v: string) => { code: (n: number) => { send: (b: unknown) => unknown }; send: (b: unknown) => unknown }; code: (n: number) => { header: (k: string, v: string) => { send: (b: unknown) => unknown } } }, partner: { platform: "hema"; bookId: string } | { platform: "xifan"; source: string; duanjuId: string }) {
  if (partner.platform === "hema") {
    const snap = loadHemaCatalog();
    const book = snap.ok ? snap.data.books[partner.bookId] : undefined;
    if (!snap.ok || !book) {
      const missing = snap.ok ? { ok: false as const, reason: "not_found" as const, message: "剧目不在河马快照里", fetchedAt: snap.fetchedAt, sourceUrl: snap.sourceUrl } : snap;
      return reply.code(snap.ok ? 404 : 200).header("cache-control", "public, max-age=30").send({ ...missing, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
    }
    return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
      ok: true, fetchedAt: snap.fetchedAt, sourceUrl: snap.sourceUrl, ...hemaDramaPayload(snap.data, book), attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
    });
  }
  const snap = loadXifanCatalog();
  const id = `xf.${partner.source}.${partner.duanjuId}`;
  const show = snap.ok ? snap.data.shows[id] : undefined;
  if (!snap.ok || !show) {
    const missing = snap.ok ? { ok: false as const, reason: "not_found" as const, message: "剧目不在西饭快照里", fetchedAt: snap.fetchedAt, sourceUrl: snap.sourceUrl } : snap;
    return reply.code(snap.ok ? 404 : 200).header("cache-control", "public, max-age=30").send({ ...missing, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
  }
  return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
    ok: true, fetchedAt: snap.fetchedAt, sourceUrl: snap.sourceUrl, ...xifanDramaPayload(snap.data, show), attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
  });
}

async function replyLppList(reply: { header: (k: string, v: string) => { send: (b: unknown) => unknown } }, query: { list?: string; cycle?: string; cat?: string }) {
  const list = parseLppList(String(query.list || "hot"));
  const cycle = parseLppCycle(String(query.cycle || "day"));
  const category = parseLppCategory(String(query.cat || "0"));
  const snap = await loadLppdj();
  if (!snap.ok) return reply.header("cache-control", "public, max-age=30").send({ ...snap, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
  if (!list || (list === "hot" && (!cycle || !category))) {
    return reply.header("cache-control", "public, max-age=30").send({
      ok: false, reason: "not_found", message: "没有这个绿泡泡榜单组合", fetchedAt: snap.fetchedAt, sourceUrl: snap.sourceUrl,
      attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
    });
  }
  return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
    ...lppListPayload(snap.data, list, cycle ?? "day", category ?? "0"), attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
  });
}

async function replyLppLibrary(reply: { header: (k: string, v: string) => { send: (b: unknown) => unknown } }, q: string, category: string, page: number) {
  const snap = await loadLppdj();
  if (!snap.ok) return reply.header("cache-control", "public, max-age=30").send({ ...snap, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
  return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
    ...lppLibraryPayload(snap.data, q, category, page), attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
  });
}

async function replyLppDrama(reply: { header: (k: string, v: string) => { code: (n: number) => { send: (b: unknown) => unknown }; send: (b: unknown) => unknown }; code: (n: number) => { header: (k: string, v: string) => { send: (b: unknown) => unknown } } }, playletId: string) {
  const snap = await loadLppdj();
  const drama = snap.ok ? lppDramaPayload(snap.data, playletId) : null;
  if (!snap.ok || !drama) {
    const missing = snap.ok ? { ok: false as const, reason: "not_found" as const, message: "剧目不在绿泡泡剧库里", fetchedAt: snap.fetchedAt, sourceUrl: snap.sourceUrl } : snap;
    return reply.code(snap.ok ? 404 : 200).header("cache-control", "public, max-age=30").send({ ...missing, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
  }
  return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
    ok: true, fetchedAt: snap.fetchedAt, sourceUrl: snap.sourceUrl, ...drama, attribution: ATTRIBUTION, source: DEFAULT_SOURCE,
  });
}

async function replyDouyinLibrary(reply: { header: (k: string, v: string) => { send: (b: unknown) => unknown } }, q: string, page: number) {
  const snap = await loadDouyinSnapshot();
  if (!snap.ok) {
    return reply.header("cache-control", "public, max-age=30").send({ ...snap, attribution: ATTRIBUTION, source: DEFAULT_SOURCE });
  }
  const size = 40;
  let items = snap.data.library;
  if (q) {
    items = items.filter((d) => d.title.includes(q) || d.tags.some((t) => t.includes(q)) || d.topics.some((t) => t.includes(q)) || d.id.includes(q));
  }
  const start = (page - 1) * size;
  return reply.header("cache-control", "public, max-age=60, s-maxage=120").send({
    ok: true,
    platform: "douyin",
    q,
    page,
    size,
    total: items.length,
    pages: Math.max(1, Math.ceil(items.length / size) || 1),
    items: items.slice(start, start + size).map((d) => ({
      id: d.id, title: d.title, tags: d.tags, cover: d.cover, play_vv: d.play_vv, heat: d.hot_value ?? undefined,
    })),
    attribution: ATTRIBUTION,
    source: DEFAULT_SOURCE,
  });
}
