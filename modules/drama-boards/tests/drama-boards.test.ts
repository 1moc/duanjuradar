// Charts module: parse published JSON, cache, HTTP 200 on success/empty/error,
// nav labels and wiring, and no live network during tests.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { closeDb } from "@aihot/backend/db";
import { stopBoss } from "@aihot/backend/jobs/queue";
import { installModules } from "@aihot/backend/modules";
import { MODULES } from "@aihot/site/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { buildApp } from "../../../apps/api/src/app.ts";
import { BOARDS_NAV_ITEMS, BOARDS_SECTION, BOARDS_TAB, BOARDS_TAB_LABEL } from "../nav.ts";
import { officialWatchUrl } from "../backend/watch.ts";
import { composeHighlights } from "../backend/highlights.ts";
import { factCheck, DayDraftSchema, type JournalPacket } from "../backend/journal-validate.ts";
import {
  clearDramaBoardsCache,
  loadBoards,
  loadInsights,
  loadStatus,
  parseBoards,
  parseInsights,
  parseMovers,
  parsePotential,
  parseStatus,
  parseTags,
  setDramaBoardsGetter,
  setDramaBoardsSourceUrl,
  type JsonGetter,
} from "../backend/client.ts";
import { formatDelta, formatHeat, ATTRIBUTION, EDITION_ATTRIBUTION } from "../backend/format.ts";
import { aboutPlatformHref, boardJournalDayPath, describePlatforms, dramaProfileText, hongguoDayPage, latestSnapshotLabel } from "../geo-facts.ts";
import { catalogStampTotals, readCatalogStamp, resetCatalogStamps } from "../backend/catalog-stamp.ts";
import { editionPublicDir, editionStatus } from "../backend/edition.ts";
import { buildDouyinSnapshot, clearDouyinCache, matchDramaTitle, normalizeDramaTitle, officialDouyinShareUrl, readDouyinStore, setDouyinGetter } from "../backend/douyin.ts";

const fixtures = fileURLToPath(new URL("../fixtures/", import.meta.url));
const read = (name: string) => readFileSync(path.join(fixtures, name), "utf8");
const json = (name: string) => JSON.parse(read(name)) as unknown;

function getter(map: Record<string, { status: number; body?: string; file?: string }>): JsonGetter {
  return async (url) => {
    const name = url.split("/").pop() ?? "";
    const hit = map[url] ?? map[name];
    if (!hit) return { status: 404, body: "" };
    return { status: hit.status, body: hit.body ?? (hit.file ? read(hit.file) : "") };
  };
}

const okMap = {
  "status.json": { status: 200, file: "status.json" },
  "insights.json": { status: 200, file: "insights.json" },
  "boards.json": { status: 200, file: "boards.json" },
  "movers.json": { status: 200, file: "movers.json" },
  "potential.json": { status: 200, file: "potential.json" },
  "tags.json": { status: 200, file: "tags.json" },
};

const quietDouyin = async () => ({ status: 200, body: JSON.stringify({ status_code: 0, series_infos: [], series_topic_cards: [] }) });

before(() => {
  setDramaBoardsSourceUrl("https://boards.test");
  setDouyinGetter(quietDouyin);
});

afterEach(() => {
  setDramaBoardsGetter(null);
  clearDramaBoardsCache();
  setDouyinGetter(quietDouyin);
  clearDouyinCache();
});

test("nav items list the uploaded workspace pages in a stable order", () => {
  assert.equal(BOARDS_SECTION, "短剧榜单");
  assert.equal(BOARDS_TAB_LABEL, "榜单");
  assert.equal(BOARDS_TAB.to, "/boards");
  assert.deepEqual(BOARDS_NAV_ITEMS.map((i) => i.to), [
    "/boards",
    "/boards/lists/hot",
    "/boards/lists/real",
    "/boards/lists/ai",
    "/boards/lists/comic",
    "/boards/lists",
    "/boards/actors",
    "/boards/movers",
    "/boards/potential",
    "/boards/tags",
    "/boards/structure",
  ]);
  assert.deepEqual(BOARDS_NAV_ITEMS.map((i) => i.label), [
    "榜单总览",
    "热播榜",
    "真人剧热播榜",
    "AI剧热播榜",
    "漫剧热播榜",
    "红果榜单",
    "演员榜",
    "飙升榜",
    "潜力新剧",
    "题材分布",
    "榜单结构",
  ]);
  assert.equal(BOARDS_NAV_ITEMS[0]!.end, true);
});

test("the site lists this module in all three module registries and keeps official chart routes", () => {
  assert.equal(MODULES.length, 1);
  assert.equal(MODULES[0]!.name, "drama-boards");
  const layout = MODULES[0]!.pages?.[0];
  assert.ok(layout && "layout" in layout);
  assert.deepEqual(layout.pages.map((p) => p.path), [
    "boards",
    "boards/lppdj",
    "boards/lists",
    "boards/lists/:boardId",
    "boards/actors",
    "boards/actors/:id",
    "boards/movers",
    "boards/potential",
    "boards/tags",
    "boards/structure",
    "boards/library",
    "boards/library/douyin",
    "boards/library/hema",
    "boards/library/xifan",
    "boards/library/lppdj",
    "boards/journal",
    "boards/journal/archive",
    "boards/journal/:slug",
    "boards/downloads",
    "boards/dramas/:id",
    "boards/about",
  ]);
  assert.equal(SERVER_MODULES.length, 1);
  assert.equal(SERVER_MODULES[0]!.name, "drama-boards");
  const engineNav = readFileSync(new URL("../../../apps/web/app/components/shell/nav.ts", import.meta.url), "utf8");
  assert.match(engineNav, /title: "阅读与查数"/);
  assert.match(engineNav, /title: "我的与站点"/);
  assert.match(engineNav, /m\.name === "drama-boards"/);
  const siteWeb = readFileSync(new URL("../../../site/modules/web.ts", import.meta.url), "utf8");
  assert.match(siteWeb, /@aihot\/drama-boards\/web/);
  const siteIndex = readFileSync(new URL("../../../site/modules/index.ts", import.meta.url), "utf8");
  assert.match(siteIndex, /@aihot\/drama-boards"/);
});

test("parsers accept the published JSON shapes and reject missing fields", () => {
  const status = parseStatus(json("status.json"));
  assert.equal(status?.latest_date, "2026-11-22");
  assert.equal(status?.stale, false);
  const boards = parseBoards(json("boards.json"));
  assert.equal(boards?.boards[0]?.rows[0]?.title, "测试剧甲");
  assert.equal(boards?.boards[0]?.rows[0]?.heat, 100_000_000);
  assert.equal(boards?.boards[0]?.dropped[0]?.title, "测试剧丙");
  const empty = parseBoards(json("boards-empty.json"));
  assert.equal(empty?.boards[0]?.rows.length, 0);
  assert.equal(parseInsights(json("insights.json"))?.items[0]?.text.includes("测试剧甲"), true);
  assert.ok(parseMovers(json("movers.json"))?.lists.fav?.items.length);
  assert.ok(parsePotential(json("potential.json"))?.items.length);
  assert.ok(parseTags(json("tags.json"), "hot")?.tags.length);
  assert.equal(parseStatus("nope"), null);
  assert.equal(parseBoards({ date: "x" }), null);
});

test("heat and delta formatting stay compact", () => {
  assert.equal(formatHeat(100_000_000), "1亿");
  assert.equal(formatHeat(50_000), "5万");
  assert.equal(formatDelta(3).text, "↑3");
  assert.equal(formatDelta(-2).dir, "down");
  assert.equal(formatDelta(null).dir, "none");
  assert.match(ATTRIBUTION.license, /未附带 LICENSE/);
});

test("the client serves fixtures, caches them, and surfaces upstream failures without throwing", async () => {
  let hits = 0;
  setDramaBoardsGetter(async (url) => {
    hits += 1;
    return getter(okMap)(url);
  });
  const first = await loadStatus();
  const second = await loadStatus();
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(hits, 1);
  clearDramaBoardsCache();
  setDramaBoardsGetter(async () => ({ status: 503, body: "down" }));
  const failed = await loadBoards();
  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.equal(failed.reason, "upstream_unavailable");
    assert.match(failed.message, /503/);
  }
  clearDramaBoardsCache();
  setDramaBoardsGetter(async () => ({ status: 200, body: "not-json" }));
  const invalid = await loadInsights();
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.reason, "invalid");
});

installModules(SERVER_MODULES);
const app = await buildApp();


after(async () => {
  setDramaBoardsGetter(null);
  setDramaBoardsSourceUrl(null);
  clearDramaBoardsCache();
  await app.close();
  installModules([]);
  await stopBoss();
  await closeDb();
});

async function get(url: string) {
  return app.inject({ method: "GET", url });
}

test("overview, lists, movers, potential and tags return real rows from injected fixtures", async () => {
  setDramaBoardsGetter(getter(okMap));
  const overview = (await get("/api/drama-boards/overview")).json();
  assert.equal(overview.ok, true);
  assert.equal(overview.empty, false);
  assert.equal(overview.summaries[0].lead[0].title, "测试剧甲");
  assert.equal(overview.attribution.baseline, "1afa4a7034ec");
  const lists = (await get("/api/drama-boards/lists?board=hot")).json();
  assert.equal(lists.ok, true);
  assert.equal(lists.board.rows.length, 2);
  assert.equal(lists.board.dropped.length, 1);
  const movers = (await get("/api/drama-boards/movers?list=fav")).json();
  assert.equal(movers.ok, true);
  assert.equal(movers.list.items[0].title, "测试剧乙");
  const potential = (await get("/api/drama-boards/potential")).json();
  assert.equal(potential.ok, true);
  assert.ok(potential.items.length >= 1);
  const tags = (await get("/api/drama-boards/tags?board=hot")).json();
  assert.equal(tags.ok, true);
  assert.ok(tags.tags.length >= 1);
});

test("an empty published board is a 200 empty state, not invented ranks", async () => {
  setDramaBoardsGetter(getter({ ...okMap, "boards.json": { status: 200, file: "boards-empty.json" } }));
  const overview = (await get("/api/drama-boards/overview")).json();
  assert.equal(overview.ok, true);
  assert.equal(overview.empty, true);
  assert.equal(overview.summaries[0].count, 0);
  assert.equal(overview.summaries[0].lead.length, 0);
  const lists = (await get("/api/drama-boards/lists?board=hot")).json();
  assert.equal(lists.ok, true);
  assert.equal(lists.empty, true);
  assert.equal(lists.board.rows.length, 0);
});

test("upstream failure stays HTTP 200 with ok:false so public pages can render an error state", async () => {
  setDramaBoardsGetter(async () => ({ status: 502, body: "" }));
  for (const url of [
    "/api/drama-boards/overview",
    "/api/drama-boards/lists?board=hot",
    "/api/drama-boards/movers",
    "/api/drama-boards/potential",
    "/api/drama-boards/tags",
  ]) {
    const res = await get(url);
    assert.equal(res.statusCode, 200, url);
    const body = res.json();
    assert.equal(body.ok, false, url);
    assert.equal(body.reason, "upstream_unavailable");
    assert.ok(body.message);
    assert.ok(body.attribution.repo);
  }
});

test("an unknown official board is rejected without inventing a list", async () => {
  setDramaBoardsGetter(getter(okMap));
  const res = await get("/api/drama-boards/lists?board=not-a-board");
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().ok, false);
});


const editionShipped = existsSync(path.join(editionPublicDir(), "data/hongguo/boards.json"));

test("the uploaded snapshot stays on disk with its license note, and the public UI is native", { skip: editionShipped ? false : "generated boards snapshot is not in the source tree" }, () => {
  const status = editionStatus();
  assert.equal(status.latestDate, "2026-11-20");
  assert.equal(status.generatedAt, "2026-11-21T06:48:14Z");
  assert.equal(status.historyDays, 39);
  assert.equal(status.sourceLabel, "红果短剧");
  const dir = editionPublicDir();
  assert.equal(existsSync(path.join(dir, "data/hongguo/boards.json")), true);
  assert.equal(existsSync(path.join(dir, "data/hongguo/dramas.json")), true);
  assert.equal(existsSync(path.join(dir, "assets/credits.js")), true);
  assert.equal(existsSync(path.join(dir, "SOURCE.txt")), true);
  assert.match(EDITION_ATTRIBUTION.license, /未附带 LICENSE/);
  assert.match(EDITION_ATTRIBUTION.dataUse, /2026-11-20/);
  assert.equal(EDITION_ATTRIBUTION.baseline, "083b319b1eb7689cd546d31e45a53a0b7a6602f1");
  const webDir = fileURLToPath(new URL("../web", import.meta.url));
  for (const name of readdirSync(webDir).filter((n) => n.endsWith(".tsx"))) {
    const source = readFileSync(path.join(webDir, name), "utf8");
    assert.doesNotMatch(source, /<iframe\b/, `${name} must not embed the prebuilt app`);
    assert.doesNotMatch(source, /红果短剧公开榜单工作区/, `${name} must not keep the outer workspace heading`);
  }
});

test("native APIs serve snapshot dramas, actors, journal, about and unique sitemap addresses", { skip: editionShipped ? false : "generated boards snapshot is not in the source tree" }, async () => {
  setDramaBoardsGetter(null);
  clearDramaBoardsCache();
  const about = (await get("/api/drama-boards/about")).json();
  assert.equal(about.ok, true);
  assert.equal(about.status.latestDate, "2026-11-20");
  assert.match(about.attribution.license, /未附带 LICENSE/);
  const actors = (await get("/api/drama-boards/actors")).json();
  assert.equal(actors.ok, true);
  assert.ok(actors.items.length >= 5);
  assert.equal(actors.items[0].rank, 1);
  const actor = (await get(`/api/drama-boards/actors/${encodeURIComponent(actors.items[0].id)}`)).json();
  assert.equal(actor.ok, true);
  assert.ok(actor.roles.length >= 1);
  const library = (await get("/api/drama-boards/library?q=")).json();
  assert.ok(library.total >= 1);
  const drama = (await get(`/api/drama-boards/dramas/${encodeURIComponent(library.items[0].id)}`)).json();
  assert.equal(drama.ok, true);
  assert.ok(drama.title);
  const missing = await get("/api/drama-boards/dramas/not-a-real-drama-id");
  assert.equal(missing.statusCode, 404);
  const journal = (await get("/api/drama-boards/journal")).json();
  assert.ok(journal.issues.length >= 1);
  const issue = (await get(`/api/drama-boards/journal/${encodeURIComponent(journal.issues[0].slug)}`)).json();
  assert.equal(issue.ok, true);
  assert.ok(issue.markdown);
  const downloads = (await get("/api/drama-boards/downloads")).json();
  assert.equal(downloads.ok, true);
  const structure = (await get("/api/drama-boards/structure")).json();
  assert.equal(structure.ok, true);
  // The overview API should now read the local snapshot when no getter is injected.
  clearDramaBoardsCache();
  const overview = (await get("/api/drama-boards/overview")).json();
  assert.equal(overview.ok, true);
  assert.match(overview.status.latest_date, /^\d{4}-\d{2}-\d{2}$/);
});

test("drama detail exposes snapshot KPIs, watch link and credits without inventing values", { skip: editionShipped ? false : "generated boards snapshot is not in the source tree" }, async () => {
  const res = await get("/api/drama-boards/dramas/7694653385668037657");
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.ok, true);
  assert.equal(body.title, "王妈在顾家当保姆后全家只会搞笑了");
  assert.equal(typeof body.metrics.heat, "number");
  assert.equal(typeof body.metrics.fav, "number");
  assert.equal(typeof body.metrics.like, "number");
  assert.equal(typeof body.metrics.rating, "number");
  assert.ok(body.watch_url);
  assert.ok(Array.isArray(body.credits));
  assert.ok(body.credits.length > 0);
  assert.ok(body.points.length > 0);
  assert.equal(body.best_ranks.real, 1);
});

test("journal API returns structured 短剧观察 issues from the snapshot index", { skip: editionShipped ? false : "generated boards snapshot is not in the source tree" }, async () => {
  const list = (await get("/api/drama-boards/journal")).json();
  assert.equal(list.ok, true);
  assert.equal(list.issues.length, 47);
  const latest = list.issues.find((i: { kind: string }) => i.kind === "day");
  assert.ok(latest);
  assert.match(latest.headline ?? latest.title, /陈芸可以晚一点原谅他/);
  const issue = (await get(`/api/drama-boards/journal/${encodeURIComponent(latest.slug)}`)).json();
  assert.equal(issue.ok, true);
  assert.equal(issue.headline, "陈芸可以晚一点原谅他");
  assert.ok(issue.picks?.length >= 1);
  assert.equal(issue.picks[0].verdict.includes("陈芸"), true);
  assert.ok(issue.download?.endsWith(".md"));
  assert.ok(issue.sections?.length >= 1);
  assert.equal(list.issues.filter((i: { kind: string }) => i.kind === "week").length, 6);
  assert.equal(list.issues.filter((i: { kind: string }) => i.kind === "month").length, 2);
});


test("officialWatchUrl only accepts https official player URLs for that drama id", () => {
  const id = "7694653385668037657";
  assert.equal(officialWatchUrl(id, "https://hongguoduanju.com/player/7694653385668037657"), "https://hongguoduanju.com/player/7694653385668037657");
  assert.equal(officialWatchUrl(id, "https://www.hongguoduanju.com/player/7694653385668037657"), "https://www.hongguoduanju.com/player/7694653385668037657");
  assert.equal(officialWatchUrl(id, "http://hongguoduanju.com/player/" + id), null);
  assert.equal(officialWatchUrl(id, "https://hongguoduanju.com/"), null);
  assert.equal(officialWatchUrl(id, "https://hongguoduanju.com/player/"), null);
  assert.equal(officialWatchUrl(id, "https://hongguoduanju.com/player/7706004220599618584"), null);
  assert.equal(officialWatchUrl(id, "https://hongguoduanju.com/detail?series_id=" + id), null);
  assert.equal(officialWatchUrl(id, "javascript:alert(1)"), null);
  assert.equal(officialWatchUrl(id, "https://evil.example/player/" + id), null);
  assert.equal(officialWatchUrl(id, "https://hongguoduanju.com/player/" + id + "?to=https://evil.example"), null);
  assert.equal(officialWatchUrl(id, null), null);
  assert.equal(officialWatchUrl(id, ""), null);
});

test("two real drama details expose sanitized official watch hrefs or an honest missing state", { skip: editionShipped ? false : "generated boards snapshot is not in the source tree" }, async () => {
  const wangma = (await get("/api/drama-boards/dramas/7694653385668037657")).json();
  assert.equal(wangma.title, "王妈在顾家当保姆后全家只会搞笑了");
  assert.equal(wangma.watch_url, "https://hongguoduanju.com/player/7694653385668037657");
  const other = (await get("/api/drama-boards/dramas/7698993535680269337")).json();
  assert.equal(other.title, "杀手归来，以后换我保护妈妈");
  assert.equal(other.watch_url, "https://hongguoduanju.com/player/7698993535680269337");
  const none = (await get("/api/drama-boards/dramas/7689379354006015001")).json();
  assert.equal(none.ok, true);
  assert.equal(none.watch_url, null);
});

test("overview highlights are fact cards, not the raw insight wall, and stay on the snapshot date", { skip: editionShipped ? false : "generated boards snapshot is not in the source tree" }, async () => {
  const overview = (await get("/api/drama-boards/overview")).json();
  assert.ok(overview.highlights);
  assert.ok(overview.highlights.cards.length >= 1 && overview.highlights.cards.length <= 3);
  assert.ok(["deterministic", "model", "editorial"].includes(overview.highlights.method));
  if (overview.status.latest_date && overview.highlights.data_date) {
    assert.equal(overview.highlights.data_date, overview.status.latest_date);
  }
  const composed = composeHighlights(overview.insights, overview.status.latest_date);
  assert.ok(composed.cards.every((c) => c.text.length > 0));
});



test("journal fact-check rejects invented titles, internal keys, and does not treat draft as optional", () => {
  const packet: JournalPacket = {
    slug: "day-2026-11-23",
    kind: "day",
    lo: "2026-11-23",
    hi: "2026-11-23",
    start: "2026-11-23",
    end: "2026-11-23",
    days: ["2026-11-23"],
    actual: 1,
    expected: 1,
    anchor: { id: "1", title: "谁让这个文盲修仙的第七季", synopsis: "周旋金蝉获授《浮屠镇世经》，林昭带兵渡河。" },
    other: null,
    sections: [["谁在换位", "与 2026-11-22 相比，综合榜换入 3 部。"]],
    allowed_dates: ["2026-11-22", "2026-11-23"],
    allowed_titles: ["谁让这个文盲修仙的第七季", "废土黑作坊：从造一级弹开始"],
  };
  const good = DayDraftSchema.parse({
    headline: "林昭渡河",
    deck: "《谁让这个文盲修仙的第七季》仍排在综合榜前面。",
    body: "简介只写到林昭带兵渡河，其余场面一律记为未知。",
    highlight: "只依据已核简介写渡河一事。",
    reason: "它是当天综合榜第一。",
    verdict: "先看渡河，不补对手戏。",
  });
  assert.deepEqual(factCheck(packet, good), []);
  const fromSynopsis = { ...good, body: good.body + "简介里写到获授《浮屠镇世经》。" };
  assert.deepEqual(factCheck(packet, fromSynopsis), []);
  const shortOfficial = { ...good, body: good.body + "《废土黑作坊》从第 95 名升至第 41 名。" };
  assert.deepEqual(factCheck(packet, shortOfficial), []);
  const badTitle = { ...good, body: good.body + "《一部不存在的剧》忽然来了。" };
  assert.ok(factCheck(packet, badTitle).some((e) => e.includes("title not in period data")));
  const badKey = { ...good, body: good.body + " heat_share 很高。" };
  assert.ok(factCheck(packet, badKey).some((e) => e.includes("internal field")));
  const badDate = { ...good, body: good.body + " 这事发生在 2026-12-01。" };
  assert.ok(factCheck(packet, badDate).some((e) => e.includes("date not in packet")));
});

test("douyin guest snapshot keeps 7 hot and 4 new rows and does not invent missing heat", () => {
  const series = (id: string, name: string, hot?: number) => ({
    series_id: id,
    series_name: name,
    stats: { play_vv: 1200, collect_vv: 12, total_episode: 8 },
    share_info: { share_url: `https://www.iesdouyin.com/share/playlet/detail/${id}/?schema_type=43&object_id=${id}&from_ssr=1` },
    ...(hot != null ? { hot_value: hot } : {}),
    cover_url: { url_list: ["https://p3-sign.douyinpic.com/obj/example.jpg"] },
  });
  const hot = { status_code: 0, series_infos: Array.from({ length: 9 }, (_, i) => series(`74478400669378171${String(i).padStart(2, "0")}`, `热门${i}`, 1000 - i)) };
  const newest = { status_code: 0, series_infos: Array.from({ length: 6 }, (_, i) => series(`74663676835927183${String(i).padStart(2, "0")}`, i === 0 ? "《昭世录》" : `最新${i}`, 40 - i)) };
  const suggestion = { status_code: 0, has_more: 1, series_infos: [series("7375018603420878859", "短剧 · 金猪玉叶"), series("7355027637057620009", "短剧 · 你是我的蓄谋已久")] };
  const topic = { status_code: 0, has_more: 0, series_topic_cards: [{ topic_name: "六月好剧安利", series_infos: [series("7375018603420878859", "短剧 · 金猪玉叶"), series("7367693379716515850", "短剧 · 重启灿烂人生")] }] };
  const snap = buildDouyinSnapshot({
    hotBody: JSON.stringify(hot),
    newBody: JSON.stringify(newest),
    suggestionBody: JSON.stringify(suggestion),
    topicBody: JSON.stringify(topic),
  });
  assert.ok(snap);
  assert.equal(snap.hot.length, 7);
  assert.equal(snap.newest.length, 4);
  assert.equal(snap.newest[0]?.title, "《昭世录》");
  assert.equal(snap.hot[0]?.hot_rank, 1);
  assert.equal(snap.hot[0]?.share_url?.includes("iesdouyin.com"), true);
  const suggested = snap.library.find((item) => item.id === "7375018603420878859");
  assert.equal(suggested?.hot_value, null);
  assert.equal(suggested?.topics.includes("六月好剧安利"), true);
  assert.deepEqual(snap.suggestion.map((item) => item.id), ["7375018603420878859", "7355027637057620009"]);
  assert.equal(snap.suggestion[0]?.hot_value, null);
  assert.equal(snap.suggestion[0]?.hot_rank, null);
  assert.equal(snap.topics[0]?.name, "六月好剧安利");
  assert.deepEqual(snap.topics[0]?.series.map((item) => item.id), ["7375018603420878859", "7367693379716515850"]);
  assert.equal(normalizeDramaTitle("短剧 · 金猪玉叶"), "金猪玉叶");
  assert.equal(normalizeDramaTitle("《昭世录》"), "昭世录");
  assert.equal(matchDramaTitle("短剧 · 金猪玉叶", [{ id: "hg", title: "金猪玉叶" }])?.id, "hg");
  assert.equal(matchDramaTitle("短剧 · 你是我的蓄谋已久", [
    { id: "a", title: "别逃！校花对你蓄谋已久" },
    { id: "b", title: "别逃！校花对你蓄谋已久第2季" },
  ]), null);
  assert.equal(officialDouyinShareUrl("7447840066937817128", "https://example.com/share/7447840066937817128"), null);
  assert.equal(snap.library.some((item) => item.cover?.includes("douyinpic.com")), true);
});

function writeCatalog(dir: string, catalog: unknown) {
  writeFileSync(path.join(dir, "catalog.json"), JSON.stringify(catalog));
}

test("douyin store keeps official suggestion and topic order and does not infer either list", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "douyin-boards-"));
  try {
    const series = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
      id, title, cover: null, synopsis: null, account: null, episodes: null, tags: [], play_vv: null, collect_vv: null, hot_value: null, share_url: null, hot_rank: null, new_rank: null, topics: [], ...extra,
    });
    writeCatalog(dir, {
      updated_at: "2026-12-05T14:00:00+08:00",
      source: "https://api.amemv.com/aweme/v1/series/billboard/",
      suggestion: ["7355027637057620009", "7375018603420878859"],
      topics: [
        { name: "六月好剧安利", series: ["7375018603420878859", "7367693379716515850"] },
        { name: "热烈浪漫夏日剧场", series: ["7375018603420878859", "7355027637057620009"] },
      ],
      series: {
        "7447840066937817100": series("7447840066937817100", "热门", { hot_rank: 1, hot_value: 10, play_vv: 100 }),
        "7375018603420878859": series("7375018603420878859", "短剧 · 金猪玉叶", { topics: ["六月好剧安利", "热烈浪漫夏日剧场"], play_vv: 20 }),
        "7355027637057620009": series("7355027637057620009", "短剧 · 你是我的蓄谋已久", { topics: ["热烈浪漫夏日剧场"] }),
        "7367693379716515850": series("7367693379716515850", "短剧 · 重启灿烂人生", { topics: ["六月好剧安利"] }),
      },
    });
    const loaded = readDouyinStore(dir);
    assert.equal(loaded?.ok, true);
    if (!loaded?.ok) return;
    assert.deepEqual(loaded.data.suggestion.map((item) => item.id), ["7355027637057620009", "7375018603420878859"]);
    assert.equal(loaded.data.suggestion.some((item) => item.id === "7447840066937817100"), false);
    assert.deepEqual(loaded.data.topics.map((card) => card.name), ["六月好剧安利", "热烈浪漫夏日剧场"]);
    assert.deepEqual(loaded.data.topics[0]?.series.map((item) => item.id), ["7375018603420878859", "7367693379716515850"]);
    assert.deepEqual(loaded.data.topics[1]?.series.map((item) => item.id), ["7375018603420878859", "7355027637057620009"]);
    assert.equal(loaded.data.hot[0]?.id, "7447840066937817100");

    const snapDir = path.join(dir, "snapshots");
    mkdirSync(snapDir);
    const older = { suggestion: [{ series_id: "7367693379716515850", title: "短剧 · 重启灿烂人生" }], topics: [{ name: "旧专题", series: [{ series_id: "7367693379716515850", title: "短剧 · 重启灿烂人生" }] }] };
    const newer = { suggestion: [{ series_id: "7355027637057620009", title: "短剧 · 你是我的蓄谋已久" }, { series_id: "7375018603420878859", title: "短剧 · 金猪玉叶" }], topics: [{ name: "新专题", series: [{ series_id: "7375018603420878859", title: "短剧 · 金猪玉叶" }] }] };
    writeFileSync(path.join(snapDir, "20261205T090000+0800.json"), JSON.stringify(older));
    writeFileSync(path.join(snapDir, "20261205T140000+0800.json"), JSON.stringify(newer));
    writeFileSync(path.join(snapDir, "notes.json"), JSON.stringify({ suggestion: ["7447840066937817100"] }));
    const catalog = JSON.parse(readFileSync(path.join(dir, "catalog.json"), "utf8")) as { suggestion?: unknown; topics?: unknown };
    delete catalog.suggestion;
    delete catalog.topics;
    writeCatalog(dir, catalog);
    const fallback = readDouyinStore(dir);
    assert.equal(fallback?.ok, true);
    if (!fallback?.ok) return;
    assert.deepEqual(fallback.data.suggestion.map((item) => item.id), ["7355027637057620009", "7375018603420878859"]);
    assert.deepEqual(fallback.data.topics.map((card) => card.name), ["新专题"]);

    const bareDir = mkdtempSync(path.join(tmpdir(), "douyin-boards-bare-"));
    try {
      writeCatalog(bareDir, {
        updated_at: "2026-12-05T14:00:00+08:00",
        series: {
          "7447840066937817100": series("7447840066937817100", "热门", { hot_rank: 1 }),
          "7375018603420878859": series("7375018603420878859", "短剧 · 金猪玉叶", { topics: ["六月好剧安利"] }),
        },
      });
      const bare = readDouyinStore(bareDir);
      assert.equal(bare?.ok, true);
      if (!bare?.ok) return;
      assert.deepEqual(bare.data.suggestion, []);
      assert.deepEqual(bare.data.topics, []);
    } finally {
      rmSync(bareDir, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("douyin boards endpoint returns suggestion and topic order without ranks", async () => {
  const series = (id: string, name: string) => ({
    series_id: id,
    series_name: name,
    stats: { play_vv: 1200, collect_vv: 12, total_episode: 8 },
    share_info: { share_url: `https://www.iesdouyin.com/share/playlet/detail/${id}/?object_id=${id}` },
  });
  const bodies: Record<string, unknown> = {
    hot: { status_code: 0, series_infos: [series("7447840066937817100", "热门")] },
    new: { status_code: 0, series_infos: [series("7466367683592718300", "最新")] },
    suggestion: { status_code: 0, series_infos: [series("7355027637057620009", "短剧 · 你是我的蓄谋已久"), series("7375018603420878859", "短剧 · 金猪玉叶")] },
    topic: { status_code: 0, series_topic_cards: [
      { topic_name: "六月好剧安利", series_infos: [series("7375018603420878859", "短剧 · 金猪玉叶")] },
      { topic_name: "热烈浪漫夏日剧场", series_infos: [series("7355027637057620009", "短剧 · 你是我的蓄谋已久"), series("7375018603420878859", "短剧 · 金猪玉叶")] },
    ] },
  };
  setDouyinGetter(async (url) => {
    const key = url.includes("suggestion") ? "suggestion" : url.includes("topic/cards") ? "topic" : url.includes("billboard_type=2") ? "new" : "hot";
    return { status: 200, body: JSON.stringify(bodies[key]) };
  });
  clearDouyinCache();
  const body = (await get("/api/drama-boards/douyin/boards")).json();
  assert.equal(body.ok, true);
  assert.equal(body.platform, "douyin");
  assert.deepEqual(body.suggestion.map((row: { id: string }) => row.id), ["7355027637057620009", "7375018603420878859"]);
  assert.equal(body.suggestion[0].rank, undefined);
  assert.equal(body.suggestion[0].heat, null);
  assert.deepEqual(body.topics.map((card: { name: string }) => card.name), ["六月好剧安利", "热烈浪漫夏日剧场"]);
  assert.deepEqual(body.topics[1].series.map((row: { id: string }) => row.id), ["7355027637057620009", "7375018603420878859"]);
  const issue = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../web/journal-issue.tsx"), "utf8");
  const boards = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../web/douyin-journal.tsx"), "utf8");
  const reader = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../web/journal-reader.tsx"), "utf8");
  assert.match(issue, /latestIssue\(issues, "day"\)/);
  assert.match(issue, /latestIssue\(data\.issues, "day"\)/);
  assert.match(boards, /推荐榜/);
  assert.match(boards, /专题榜/);
  assert.match(boards, /\/boards\/dramas\//);
  assert.doesNotMatch(boards, /dj-rank-number/);
  assert.doesNotMatch(reader, /推荐榜|专题榜/);
});

test("douyin lists page serves hot, new, suggestion and official topics without invented ranks", async () => {
  const series = (id: string, name: string, hot?: number) => ({
    series_id: id,
    series_name: name,
    stats: { play_vv: 1200, collect_vv: 12, total_episode: 8 },
    share_info: { share_url: `https://www.iesdouyin.com/share/playlet/detail/${id}/?object_id=${id}` },
    ...(hot != null ? { hot_value: hot } : {}),
  });
  const bodies: Record<string, unknown> = {
    hot: { status_code: 0, series_infos: [series("7447840066937817100", "热门甲", 900), series("7447840066937817101", "热门乙", 800)] },
    new: { status_code: 0, series_infos: [series("7466367683592718300", "最新甲", 40), series("7466367683592718301", "最新乙", 30)] },
    suggestion: { status_code: 0, series_infos: [series("7355027637057620009", "短剧 · 你是我的蓄谋已久"), series("7375018603420878859", "短剧 · 金猪玉叶")] },
    topic: { status_code: 0, series_topic_cards: [
      { topic_name: "六月好剧安利", series_infos: [series("7375018603420878859", "短剧 · 金猪玉叶"), series("7367693379716515850", "短剧 · 重启灿烂人生")] },
      { topic_name: "热烈浪漫夏日剧场", series_infos: [series("7355027637057620009", "短剧 · 你是我的蓄谋已久"), series("7375018603420878859", "短剧 · 金猪玉叶")] },
    ] },
  };
  setDouyinGetter(async (url) => {
    const key = url.includes("suggestion") ? "suggestion" : url.includes("topic/cards") ? "topic" : url.includes("billboard_type=2") ? "new" : "hot";
    return { status: 200, body: JSON.stringify(bodies[key]) };
  });
  clearDouyinCache();

  const hot = (await get("/api/drama-boards/lists?board=douyin")).json();
  assert.equal(hot.ok, true);
  assert.equal(hot.board.list, "hot");
  assert.equal(hot.board.label, "热剧榜");
  assert.equal(hot.board.ranked, true);
  assert.deepEqual(hot.board.rows.map((row: { id: string; rank: number }) => [row.id, row.rank]), [["7447840066937817100", 1], ["7447840066937817101", 2]]);

  const newest = (await get("/api/drama-boards/lists?board=douyin&list=new")).json();
  assert.equal(newest.board.list, "new");
  assert.equal(newest.board.label, "新剧榜");
  assert.deepEqual(newest.board.rows.map((row: { id: string; rank: number }) => [row.id, row.rank]), [["7466367683592718300", 1], ["7466367683592718301", 2]]);

  const unknown = (await get("/api/drama-boards/lists?board=douyin&list=nope")).json();
  assert.equal(unknown.board.list, "hot");
  assert.equal(unknown.board.rows[0].id, "7447840066937817100");

  const suggest = (await get("/api/drama-boards/lists?board=douyin&list=suggest")).json();
  assert.equal(suggest.board.list, "suggest");
  assert.equal(suggest.board.label, "推荐榜");
  assert.equal(suggest.board.ranked, false);
  assert.deepEqual(suggest.board.rows.map((row: { id: string }) => row.id), ["7355027637057620009", "7375018603420878859"]);
  assert.equal(suggest.board.rows[0].rank, undefined);
  assert.equal(suggest.board.rows[0].heat, null);
  assert.equal(suggest.board.rows.some((row: { id: string }) => row.id === "7447840066937817100"), false);

  const first = (await get("/api/drama-boards/lists?board=douyin&list=topic")).json();
  assert.equal(first.board.list, "topic");
  assert.equal(first.board.topic, "六月好剧安利");
  assert.equal(first.board.label, "六月好剧安利");
  assert.deepEqual(first.board.topics.map((card: { name: string }) => card.name), ["六月好剧安利", "热烈浪漫夏日剧场"]);
  assert.deepEqual(first.board.rows.map((row: { id: string }) => row.id), ["7375018603420878859", "7367693379716515850"]);
  assert.equal(first.board.rows[0].rank, undefined);

  const second = (await get("/api/drama-boards/lists?board=douyin&list=topic&topic=" + encodeURIComponent("热烈浪漫夏日剧场"))).json();
  assert.equal(second.board.topic, "热烈浪漫夏日剧场");
  assert.deepEqual(second.board.rows.map((row: { id: string }) => row.id), ["7355027637057620009", "7375018603420878859"]);
  assert.equal(second.board.rows[0].rank, undefined);

  const missing = (await get("/api/drama-boards/lists?board=douyin&list=topic&topic=" + encodeURIComponent("不存在的专题"))).json();
  assert.equal(missing.board.topic, "六月好剧安利");
  assert.deepEqual(missing.board.rows.map((row: { id: string }) => row.id), ["7375018603420878859", "7367693379716515850"]);

  const dir = path.dirname(fileURLToPath(import.meta.url));
  const lists = readFileSync(path.join(dir, "../web/lists.tsx"), "utf8");
  const journal = readFileSync(path.join(dir, "../web/journal-issue.tsx"), "utf8");
  assert.match(lists, /aria-label="抖音短剧榜"/);
  assert.match(lists, /热剧榜/);
  assert.match(lists, /list=new/);
  assert.match(lists, /新剧榜/);
  assert.match(lists, /list=suggest/);
  assert.match(lists, /推荐榜/);
  assert.match(lists, /list=topic/);
  assert.match(lists, /专题榜/);
  assert.match(lists, /aria-label="专题"/);
  assert.match(lists, /placeholder="搜索剧名或题材"/);
  assert.match(lists, /ranked && row\.rank != null && row\.rank > 0/);
  assert.doesNotMatch(lists, /六月好剧安利|热烈浪漫夏日剧场/);
  assert.match(journal, /DouyinJournalBoards/);
});

test("board journal day links use the snapshot date and do not invent one", () => {
  assert.equal(boardJournalDayPath("2026-12-10"), "/boards/journal/day-2026-12-10");
  assert.equal(boardJournalDayPath("2026-12-10T00:00:00Z"), null);
  assert.equal(boardJournalDayPath(""), null);
  assert.equal(boardJournalDayPath(null), null);
  assert.equal(aboutPlatformHref("hongguo"), "/boards/about#hongguo");
  assert.equal(aboutPlatformHref("douyin"), "/boards/about#douyin");
  assert.equal(aboutPlatformHref("hema"), "/boards/about#hema");
  assert.equal(aboutPlatformHref("xifan"), "/boards/about#xifan");
  assert.equal(latestSnapshotLabel(null), "最近成功快照：未公布");
  assert.equal(latestSnapshotLabel("not-a-date"), "最近成功快照：未公布");
});

test("hongguo day brief is built from the matching snapshot and does not borrow another day", () => {
  const snapshot = {
    date: "2026-03-02",
    prev_date: "2026-03-01",
    boards: [
      {
        id: "hot",
        label: "热播榜",
        date: "2026-03-02",
        prev_date: "2026-03-01",
        rows: [
          { title: "甲剧", rank: 1, delta: 0, badge: null },
          { title: "乙剧", rank: 62, delta: 24, badge: null },
          { title: "丙剧", rank: 8, delta: null, badge: "new" },
        ],
      },
      {
        id: "ai",
        label: "AI剧热播榜",
        date: "2026-03-02",
        prev_date: "2026-03-01",
        rows: [{ title: "丁剧", rank: 1, delta: null, badge: "new" }],
      },
    ],
  };
  const facts = hongguoDayPage(snapshot, "2026-03-02");
  assert.ok(facts);
  assert.match(facts.heading, /2026-03-02/);
  assert.match(facts.heading, /红果短剧/);
  assert.match(facts.heading, /热播榜/);
  assert.match(facts.heading, /AI剧热播榜/);
  assert.match(facts.lead, /比较日期为 2026-03-01 与 2026-03-02/);
  assert.match(facts.lead, /热播榜榜首是《甲剧》，第 1 名/);
  assert.match(facts.lead, /本期第 62 名/);
  assert.match(facts.lead, /上升 24 位/);
  assert.match(facts.lead, /不换算上一期名次/);
  assert.doesNotMatch(facts.lead, /留榜 2 部/);
  assert.doesNotMatch(facts.lead, /86/);
  assert.equal(facts.boards.length, 2);
  assert.match(facts.boards[0]!.text, /留榜 2 部/);
  assert.match(facts.boards[1]!.text, /没有可比较的留榜条目/);
  const archived = hongguoDayPage(snapshot, "2026-03-01", {
    date: "2026-03-01",
    headline: "戊剧登顶综合榜",
    deck: "2026-03-01 综合榜换入 3 部，《戊剧》位列第一。",
  });
  assert.ok(archived);
  assert.match(archived.heading, /2026-03-01 红果短剧综合榜日报/);
  assert.match(archived.lead, /戊剧/);
  assert.match(archived.lead, /平台红果短剧/);
  assert.doesNotMatch(archived.lead, /甲剧|乙剧|丁剧|不一致/);
  assert.equal(archived.boards.length, 0);
  const missingDay = hongguoDayPage(snapshot, "2026-03-01");
  assert.match(missingDay!.lead, /没有归档快照/);
  assert.doesNotMatch(missingDay!.lead, /甲剧|乙剧|丁剧/);
  assert.match(hongguoDayPage(null, "2026-03-02")!.lead, /没有归档快照/);
});

test("drama rank text shows consecutive snapshots and does not backfill a missing previous rank", () => {
  const text = dramaProfileText({
    platform: "hongguo",
    episodes: 59,
    launchedOn: "2026-12-07",
    snapshotDate: "2026-12-10",
    ranks: { hot: 26, ai: 6 },
    points: [
      { date: "2026-12-09", ranks: { ai: 61 } },
      { date: "2026-12-10", ranks: { ai: 6, hot: 26 } },
    ],
    deltas: { ai: 55 },
  });
  assert.match(text.profile, /59 集/);
  assert.match(text.profile, /2026-12-07 上线/);
  assert.match(text.profile, /当期平台红果短剧/);
  assert.match(text.profile, /综合热播榜第 26 名/);
  assert.match(text.profile, /AI 剧榜第 6 名/);
  assert.match(text.movement, /AI 剧榜有连续可比快照：2026-12-09 第 61 名，2026-12-10 第 6 名/);
  assert.match(text.movement, /上升 55 位/);
  assert.match(text.movement, /综合热播榜只有 2026-12-10 第 26 名/);
  assert.match(text.movement, /不推算涨幅/);
  assert.doesNotMatch(text.movement, /综合热播榜有连续/);
  assert.doesNotMatch(text.movement, /综合热播榜只有 2026-12-10 第 26 名。当期快照给出的名次差/);
  assert.doesNotMatch(`${text.profile}${text.movement}`, /第 0 名/);
  const deltaOnly = dramaProfileText({
    platform: "hongguo",
    ranks: { hot: 4 },
    points: [],
    deltas: { hot: 3 },
    snapshotDate: "2026-04-01",
  });
  assert.match(deltaOnly.movement, /来源是本期差值/);
  assert.match(deltaOnly.movement, /不反推/);
  assert.doesNotMatch(deltaOnly.movement, /上一期第/);
  const missing = dramaProfileText({ platform: "hongguo", ranks: {}, points: [], deltas: {} });
  assert.match(missing.profile, /没有名次/);
  assert.equal(missing.movement, "");
  assert.doesNotMatch(`${missing.profile}${missing.movement}`, /0/);
  const partner = dramaProfileText({ platform: "hema", episodes: 12, ranks: {} });
  assert.match(partner.profile, /没有官方名次/);
  assert.match(partner.movement, /不推算涨幅/);
});

test("about facts label the bundled date as the baseline and leave unread platforms unpublished", () => {
  const facts = describePlatforms({
    baseline: { date: "2026-11-20", generatedAt: "2026-11-21T06:48:14Z", historyDays: 39 },
    hongguo: {
      date: "2026-12-10",
      fetchedAt: "2026-12-10T02:45:22Z",
      historyDays: 59,
      boards: [{ label: "热播榜", count: 100, labelDate: "2026-12-10" }],
    },
    douyin: { date: null, fetchedAt: null },
    hema: { date: null, fetchedAt: null, columns: null, titles: null },
    xifan: { date: "2026-12-10", fetchedAt: "2026-12-10T03:00:05.000+08:00", genres: 11, titles: 30 },
  });
  assert.equal(facts.baseline?.label, "初始基准");
  assert.equal(facts.baseline?.date, "2026-11-20");
  assert.equal(facts.platforms.map((item) => item.id).join(","), "hongguo,douyin,hema,xifan");
  const hongguo = facts.platforms[0]!;
  assert.equal(hongguo.latestDate, "2026-12-10");
  assert.match(hongguo.coverage, /热播榜（100 部，榜单日期 2026-12-10）/);
  assert.match(hongguo.tracked ?? "", /59/);
  assert.equal(facts.platforms[1]!.latestDate, null);
  assert.match(facts.platforms[2]!.coverage, /不补/);
  assert.equal(facts.platforms[3]!.latestDate, "2026-12-10");
  assert.equal(describePlatforms({
    baseline: null,
    hongguo: null,
    douyin: null,
    hema: null,
    xifan: null,
  }).baseline, null);
  const about = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../web/about.tsx"), "utf8");
  assert.match(about, /初始基准/);
  assert.match(about, /data\.attribution\.license/);
  assert.match(about, /data\.attribution\.dataUse/);
  assert.match(about, /data\.sourceNote/);
  const note = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../web/ui.tsx"), "utf8");
  assert.match(note, /aboutPlatformHref/);
  const home = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../apps/web/app/routes/home.tsx"), "utf8");
  assert.match(home, /journalSlug/);
  assert.match(home, /当日日报/);
  const aboutApi = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../backend/snapshot.ts"), "utf8");
  assert.doesNotMatch(aboutApi, /loadHemaCatalog|loadXifanCatalog/);
  assert.match(aboutApi, /readCatalogStamp/);
});

test("catalog stamps read only the file head and do not reread the same version", () => {
  resetCatalogStamps();
  const dir = mkdtempSync(path.join(tmpdir(), "stamp-"));
  const file = path.join(dir, "catalog.json");
  const body = `{\n  "fetchedAt": "2026-12-10T11:00:05.341+08:00",\n  "books": ${JSON.stringify("x".repeat(80_000))}\n}\n`;
  writeFileSync(file, body);
  const first = readCatalogStamp(file, "fetchedAt");
  const second = readCatalogStamp(file, "fetchedAt");
  assert.equal(first.date, "2026-12-10");
  assert.equal(first.cached, false);
  assert.ok(first.bytes > 0 && first.bytes <= 2048);
  assert.equal(second.cached, true);
  assert.equal(second.bytes, 0);
  assert.equal(second.date, "2026-12-10");
  assert.equal(catalogStampTotals().reads, 1);
  assert.ok(catalogStampTotals().bytes <= 2048);
  const later = new Date(Date.now() + 5000);
  writeFileSync(file, body.replace("2026-12-10", "2026-12-11"));
  utimesSync(file, later, later);
  const moved = readCatalogStamp(file, "fetchedAt");
  assert.equal(moved.date, "2026-12-11");
  assert.equal(moved.cached, false);
  assert.equal(catalogStampTotals().reads, 2);
  writeFileSync(file, `{"note":"no timestamp"}\n`);
  utimesSync(file, new Date(later.getTime() + 5000), new Date(later.getTime() + 5000));
  const unreadable = readCatalogStamp(file, "fetchedAt");
  assert.equal(unreadable.date, "2026-12-11");
  assert.equal(catalogStampTotals().reads, 3);
  rmSync(dir, { recursive: true, force: true });
});

test("structure page source presents Chinese metrics and cards, not a raw lifecycle dump", () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(path.join(dir, "../web/structure.tsx"), "utf8");
  assert.ok(src.includes("剧龄分布"));
  assert.ok(src.includes("热度占比"));
  assert.ok(src.includes("FilmGrid"));
  assert.ok(!src.includes("JSON.stringify"));
  assert.ok(!src.includes("<pre"));
  assert.match(src, /主要剧龄/);
});
