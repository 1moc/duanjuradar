// 绿泡泡热榜九种组合、剧库全量、缺值不补 0。夹具在测试里生成，不访问 lidod.com。
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildLppSnapshot, clearLppdjCache, latestPeriod, lppAboutPlatform, lppBoardHref, lppDownloadBody, lppDownloadFiles, lppDramaPayload, lppLibraryPayload, lppListPayload, lppOverviewPayload, loadLppdj, parseLppId, setLppdjGetter,
} from "../backend/lppdj.ts";

function boardRow(partial: Record<string, string>) {
  return {
    日期: "2026-12-09",
    分榜: "热榜 · 日榜",
    筛选条件: JSON.stringify({ filterType: "0", popularType: "9", rankType: "day" }),
    排名: "1",
    playletId: "1001",
    剧名: "日榜剧",
    热度: "290000000",
    热度原文: "2.9亿",
    题材: "都市",
    剧场: "午时剧场",
    ...partial,
  };
}

function catalogRow(partial: Record<string, string>) {
  return {
    playletId: "1001",
    剧名: "日榜剧",
    剧场: "午时剧场",
    集数: "42",
    题材: "都市、家庭",
    标签: "女频",
    封面: "https://www.lidod.com/lppdj/img/1001.jpg",
    简介: "一部有简介的剧。",
    详情状态: "已获取",
    海报线上地址: "https://www.lidod.com/lppdj/img/1001.jpg",
    绿泡泡最高热度: "3.3亿",
    绿泡泡上线时间: "2026-11-02",
    绿泡泡来源: "午时剧场",
    绿泡泡热播榜最高排名: "4",
    ...partial,
  };
}

function dataset(name: string, data: unknown[]) {
  return { dataset: name, total: data.length, data };
}

function sample() {
  const board = [
    boardRow({}),
    boardRow({ 日期: "2026-12-08", 排名: "2", playletId: "1002", 剧名: "旧日榜", 热度原文: "1亿" }),
    boardRow({ 排名: "31", playletId: "1003", 剧名: "超出前三十" }),
    boardRow({ 排名: "", playletId: "1004", 剧名: "没有名次", 热度原文: "", 热度: "" }),
    boardRow({
      日期: "2026-11-30 ~ 2026-12-06",
      筛选条件: JSON.stringify({ filterType: "1", popularType: "9", rankType: "week" }),
      playletId: "2001",
      剧名: "周榜真人",
      热度原文: "",
      热度: "0",
    }),
    boardRow({
      日期: "2026-11-23 ~ 2026-11-29",
      筛选条件: JSON.stringify({ filterType: "1", popularType: "9", rankType: "week" }),
      排名: "5",
      playletId: "2002",
      剧名: "更早的周榜",
    }),
    boardRow({
      日期: "2026-11",
      筛选条件: JSON.stringify({ filterType: "2", popularType: "9", rankType: "month" }),
      playletId: "3001",
      剧名: "月榜AI",
      热度原文: "7.3亿",
    }),
    boardRow({
      日期: "2026-12-10",
      筛选条件: JSON.stringify({ popularType: "3" }),
      playletId: "9001",
      剧名: "总榜剧",
      热度原文: "",
      热度: "",
    }),
    boardRow({
      日期: "2026-12-10",
      筛选条件: JSON.stringify({ popularType: "6" }),
      playletId: "1001",
      剧名: "日榜剧",
      排名: "4",
      热度原文: "",
      热度: "",
    }),
  ];
  const catalog = [
    catalogRow({}),
    catalogRow({
      playletId: "2001",
      剧名: "周榜真人",
      海报线上地址: "http://www.lidod.com/lppdj/img/2001.jpg",
      封面: "http://www.lidod.com/lppdj/img/2001b.jpg",
      简介: "",
      集数: "0",
      绿泡泡最高热度: "0",
      绿泡泡上线时间: "",
      绿泡泡热播榜最高排名: "0",
      题材: "逆袭",
      标签: "",
    }),
    catalogRow({ playletId: "4001", 剧名: "只在剧库", 题材: "家庭", 标签: "亲情", 绿泡泡最高热度: "333439067", 简介: "" }),
    catalogRow({ playletId: "9001", 剧名: "总榜剧", 题材: "奇幻", 标签: "", 绿泡泡最高热度: "21535126", 简介: "" }),
  ];
  const snapshot = buildLppSnapshot(dataset("board_daily", board), dataset("catalog", catalog), "2026-12-10T03:00:00.000Z");
  assert.ok(snapshot);
  return snapshot;
}

test("hot boards keep the latest collected issue and ranks 1 through 30", () => {
  const snapshot = sample();
  assert.equal(latestPeriod(snapshot, "day", "0"), "2026-12-09");
  assert.equal(latestPeriod(snapshot, "week", "1"), "2026-11-30 ~ 2026-12-06");
  assert.equal(latestPeriod(snapshot, "month", "2"), "2026-11");
  const day = lppListPayload(snapshot, "hot", "day", "0");
  assert.equal(day.board.label, "绿泡泡短剧榜");
  assert.equal(day.board.rows.length, 1);
  assert.equal(day.board.rows[0]?.rank, 1);
  assert.equal(day.board.rows[0]?.title, "日榜剧");
  assert.equal(day.board.rows[0]?.heatText, "2.9亿");
  assert.equal(day.board.rows[0]?.cover, "https://www.lidod.com/lppdj/img/1001.jpg");
  assert.equal(day.board.rows[0]?.episodes, 42);
  assert.equal(day.board.rows.some((row) => row.title === "旧日榜" || row.title === "超出前三十" || row.title === "总榜剧"), false);
  const week = lppListPayload(snapshot, "hot", "week", "1");
  assert.equal(week.board.rows.length, 1);
  assert.equal(week.board.rows[0]?.title, "周榜真人");
  assert.equal(week.board.rows[0]?.heatText, null);
  assert.equal(week.board.rows[0]?.cover, null);
  assert.equal(JSON.stringify(week).includes("\"heat\":0"), false);
  assert.equal(lppListPayload(snapshot, "hot", "month", "0").empty, true);
  assert.equal(lppBoardHref("hot", "day", "0"), "/boards/lists/lppdj");
  assert.equal(lppBoardHref("hot", "week", "1"), "/boards/lists/lppdj?cycle=week&cat=1");
  const overall = lppListPayload(snapshot, "overall");
  assert.equal(overall.board.listLabel, "总榜");
  assert.equal(overall.board.rows.length, 1);
  assert.equal(overall.board.rows[0]?.title, "总榜剧");
  assert.equal(overall.board.rows[0]?.heatKind, "peak");
  assert.equal(overall.board.rows[0]?.heatText, "2153.5万");
  assert.equal(overall.board.cycle, null);
  const reputation = lppListPayload(snapshot, "reputation");
  assert.equal(reputation.board.rows[0]?.heatKind, "peak");
  assert.equal(reputation.board.rows[0]?.heatText, "3.3亿");
  assert.equal(day.board.rows[0]?.heatKind, "period");
  assert.equal(lppBoardHref("reputation"), "/boards/lists/lppdj?list=reputation");
});

test("the library keeps every catalog drama and the detail page only shows real fields", () => {
  const snapshot = sample();
  const library = lppLibraryPayload(snapshot, "", "", 1);
  assert.equal(library.total, 4);
  assert.deepEqual(library.items.map((item) => item.title), ["日榜剧", "周榜真人", "只在剧库", "总榜剧"]);
  assert.equal(library.items[0]?.heatText, "3.3亿");
  assert.equal(library.items[2]?.heatText, "3.33亿");
  assert.equal(library.items[1]?.heatText, null);
  assert.equal(library.items[1]?.cover, null);
  assert.equal(library.items[1]?.episodes, null);
  const family = lppLibraryPayload(snapshot, "", "家庭", 1);
  assert.deepEqual(family.items.map((item) => item.title), ["日榜剧", "只在剧库"]);
  const found = lppLibraryPayload(snapshot, "只在剧库", "", 1);
  assert.equal(found.total, 1);
  const detail = lppDramaPayload(snapshot, "1001");
  assert.ok(detail);
  assert.equal(detail.watch_url, null);
  assert.equal(detail.url, null);
  assert.equal(detail.chart.length, 14);
  assert.equal(detail.chart[0]?.rank, 1);
  assert.equal(detail.chart[0]?.heatText, "2.9亿");
  assert.equal(detail.meta.synopsis, "一部有简介的剧。");
  assert.doesNotMatch(detail.profileText, /一部有简介的剧/);
  const reputationRank = detail.chart.find((row) => row.label === "口碑榜");
  assert.equal(reputationRank?.rank, 4);
  assert.equal(reputationRank?.heatKind, "peak");
  assert.equal(reputationRank?.heatText, "3.3亿");
  assert.equal(detail.fields.find((field) => field.label === "历史最高热度")?.value, "3.3亿");
  assert.equal(detail.fields.some((field) => field.label === "最高热度"), false);
  const overallRank = detail.chart.find((row) => row.label === "总榜");
  assert.equal(overallRank?.rank, null);
  assert.equal(detail.fields.some((field) => field.value === "0"), false);
  assert.match(detail.profileText, /42 集/);
  assert.match(detail.profileText, /绿泡泡/);
  assert.doesNotMatch(detail.profileText, /微信短剧/);
  assert.equal(lppDramaPayload(snapshot, "4001")?.meta.synopsis, null);
  assert.equal(lppDramaPayload(snapshot, "9999"), null);
  assert.equal(parseLppId("lp.1001"), "1001");
  assert.equal(parseLppId("1001"), null);
  assert.equal(parseLppId("hm.1001"), null);
});

test("the overview keeps each board's own date, leader and genre counts", () => {
  const snapshot = buildLppSnapshot(
    dataset("board_daily", [
      boardRow({}),
      boardRow({ 日期: "2026-12-10", 筛选条件: JSON.stringify({ popularType: "6" }), playletId: "1001", 剧名: "日榜剧", 排名: "1", 热度原文: "", 热度: "" }),
    ]),
    dataset("catalog", [catalogRow({})]),
    "2026-12-10T00:00:00.000Z",
    dataset("tag_daily", [
      { 日期: "2026-12-09", 筛选条件: JSON.stringify({ filterType: "0", popularType: "9", rankType: "day" }), 题材: "都市", 部数: "18", "部数占比(%)": "60.0000", 热度占比: "54" },
      { 日期: "2026-12-09", 筛选条件: JSON.stringify({ filterType: "0", popularType: "9", rankType: "day" }), 题材: "家庭", 部数: "12", "部数占比(%)": "40" },
      { 日期: "2026-11", 筛选条件: JSON.stringify({ filterType: "0", popularType: "9", rankType: "month" }), 题材: "古装", 部数: "9", "部数占比(%)": "30" },
      { 日期: "2026-12-10", 筛选条件: JSON.stringify({ popularType: "6" }), 题材: "都市", 部数: "22", "部数占比(%)": "73.3333", 热度合计: "" },
    ]),
  );
  assert.ok(snapshot);
  const overview = lppOverviewPayload(snapshot);
  const hot = overview.boards[0]!;
  const reputation = overview.boards.find((board) => board.id === "reputation")!;
  assert.equal(hot.date, "2026-12-09");
  assert.equal(hot.lead[0]?.heatKind, "period");
  assert.equal(hot.lead[0]?.heatText, "2.9亿");
  assert.deepEqual(hot.tags.map((tag) => tag.name), ["都市", "家庭"]);
  assert.equal(hot.tags[0]?.share, "60%");
  assert.doesNotMatch(hot.highlight, /古装|上升|落榜|上一期/);
  assert.match(hot.highlight, /榜首《日榜剧》/);
  assert.equal(reputation.date, "2026-12-10");
  assert.notEqual(reputation.date, hot.date);
  assert.equal(reputation.lead[0]?.heatKind, "peak");
  assert.equal(reputation.lead[0]?.heatText, "3.3亿");
  assert.equal(reputation.tags[0]?.share, "73.3%");
  assert.equal("heatShare" in reputation, false);
});

test("a mismatched dataset is rejected instead of being shown as a board", () => {
  assert.equal(buildLppSnapshot({ dataset: "board_daily", total: 0, data: [] }, { dataset: "other", total: 0, data: [] }, "2026-12-10T00:00:00.000Z"), null);
  assert.equal(buildLppSnapshot({ dataset: "board_daily", total: 1, data: [] }, { dataset: "catalog", total: 0, data: [] }, "2026-12-10T00:00:00.000Z"), null);
});

test("comparable boards use source changes, and an empty previous period is not a debut", () => {
  const board = [
    boardRow({ 日期: "2026-12-10", 筛选条件: JSON.stringify({ popularType: "6" }), playletId: "1001", 剧名: "日榜剧", 排名: "3" }),
    boardRow({ 日期: "2026-12-11", 筛选条件: JSON.stringify({ popularType: "6" }), playletId: "1001", 剧名: "日榜剧", 排名: "1" }),
    boardRow({ 日期: "2026-12-10", 筛选条件: JSON.stringify({ popularType: "6" }), playletId: "2001", 剧名: "周榜真人", 排名: "11" }),
    boardRow({ 日期: "2026-12-11", 筛选条件: JSON.stringify({ popularType: "6" }), playletId: "4001", 剧名: "只在剧库", 排名: "2" }),
    boardRow({ 日期: "2026-12-10", 筛选条件: JSON.stringify({ popularType: "3" }), playletId: "1001", 剧名: "日榜剧", 排名: "1" }),
    boardRow({ 日期: "2026-12-11", 筛选条件: JSON.stringify({ popularType: "3" }), playletId: "9001", 剧名: "总榜剧", 排名: "1" }),
    boardRow({ 日期: "2026-11", 筛选条件: JSON.stringify({ filterType: "0", popularType: "9", rankType: "month" }), playletId: "1001", 剧名: "日榜剧", 排名: "25" }),
  ];
  const overview = {
    dataset: "overview",
    version: 1,
    total: 3,
    summary: { boardCount: 3, comparableBoardCount: 2, dramaCount: 4 },
    data: [
      {
        board: "口碑榜",
        filters: { popularType: "6" },
        period: "2026-12-11",
        previousPeriod: "2026-12-10",
        changes: { first: 1, returning: 0, dropped: 1, up: 1, down: 0 },
        firstTop3: [{ playletId: "4001" }],
        count: 2,
      },
      {
        board: "总榜",
        filters: { popularType: "3" },
        period: "2026-12-11",
        previousPeriod: "2026-12-10",
        changes: { first: 0, returning: 1, dropped: 1, up: 0, down: 0 },
        firstTop3: [],
        count: 1,
      },
      {
        board: "热榜 · 月榜 · 全部",
        filters: { filterType: "0", popularType: "9", rankType: "month" },
        period: "2026-11",
        previousPeriod: null,
        changes: { first: 30, returning: 0, dropped: 0, up: 0, down: 0 },
        firstTop3: [{ playletId: "1001" }],
        count: 1,
      },
    ],
  };
  const snapshot = buildLppSnapshot(
    dataset("board_daily", board),
    dataset("catalog", [catalogRow({}), catalogRow({ playletId: "2001", 剧名: "周榜真人" }), catalogRow({ playletId: "4001", 剧名: "只在剧库" }), catalogRow({ playletId: "9001", 剧名: "总榜剧" })]),
    "2026-12-11T00:00:00.000Z",
    null,
    overview,
  );
  assert.ok(snapshot);
  const reputation = lppOverviewPayload(snapshot).boards.find((item) => item.id === "reputation");
  assert.ok(reputation);
  assert.equal(reputation.previousPeriod, "2026-12-10");
  assert.match(reputation.compareText ?? "", /对比 2026-12-10：上升 1、下降 0、首次上榜 1、回榜 0、落榜 1（《周榜真人》）。/);
  assert.equal(reputation.lead.find((row) => row.title === "日榜剧")?.moveText, "较 2026-12-10 上升 2 位");
  assert.equal(reputation.lead.find((row) => row.title === "只在剧库")?.moveText, "对比 2026-12-10 首次上榜");
  const detail = lppDramaPayload(snapshot, "1001");
  assert.ok(detail);
  assert.match(detail.movementText, /口碑榜 2026-12-11 第 1 名，上一期第 3 名，较 2026-12-10 上升 2 位。/);
  assert.match(detail.movementText, /热榜 · 月榜 · 全部，没有上一期，不写升降，也不推算。/);
  assert.doesNotMatch(detail.movementText, /热榜 · 月榜 · 全部.*首次上榜/);
  assert.equal(detail.chart.find((row) => row.label === "热榜 · 月榜 · 全部")?.moveText ?? null, null);
  assert.match(detail.trendNote ?? "", /没有上一期的组合不补过去的点/);
  assert.doesNotMatch(detail.movementText, /每种组合只采用文件里已采集的最新一期/);
  const debut = lppDramaPayload(snapshot, "4001");
  assert.match(debut?.movementText ?? "", /口碑榜 2026-12-11 第 2 名，对比 2026-12-10 首次上榜。/);
  const returned = lppDramaPayload(snapshot, "9001");
  assert.match(returned?.movementText ?? "", /总榜 2026-12-11 第 1 名，2026-12-10 没有这部剧。/);
  assert.doesNotMatch(returned?.movementText ?? "", /总榜 2026-12-11 第 1 名，对比 2026-12-10 首次上榜/);
  const dropped = lppDramaPayload(snapshot, "2001");
  assert.match(dropped?.movementText ?? "", /口碑榜较 2026-12-10 落榜，上期第 11 名。/);
});

test("the about note keeps each hot cycle and does not treat an empty previous period as a debut", () => {
  const board = [];
  const data = [];
  for (const [cycle, period, previous] of [
    ["day", "2026-12-10", "2026-12-09"],
    ["week", "2026-11-30 ~ 2026-12-06", null],
    ["month", "2026-11", null],
  ] as const) {
    for (const cat of ["0", "1", "2"]) {
      board.push(boardRow({ 日期: period, 筛选条件: JSON.stringify({ filterType: cat, popularType: "9", rankType: cycle }), playletId: "1001", 剧名: "日榜剧", 排名: "1" }));
      data.push({
        board: `热榜 · ${cycle}`,
        filters: { filterType: cat, popularType: "9", rankType: cycle },
        period,
        previousPeriod: previous,
        changes: { first: previous ? 0 : 30, returning: 0, dropped: 0, up: 0, down: 0 },
        count: 1,
      });
    }
  }
  const snapshot = buildLppSnapshot(dataset("board_daily", board), dataset("catalog", [catalogRow({})]), "2026-12-11T00:00:00.000Z", null, { dataset: "overview", version: 1, total: data.length, data });
  assert.ok(snapshot);
  const about = lppAboutPlatform({ ok: true, fetchedAt: snapshot.fetchedAt, sourceUrl: snapshot.sourceUrl, data: snapshot });
  assert.match(about.snapshot ?? "", /热榜日榜（全部、真人、AI）最新 2026-12-10，上一期 2026-12-09/);
  assert.match(about.snapshot ?? "", /热榜周榜（全部、真人、AI）只有 2026-11-30 ~ 2026-12-06，没有上一期，不写升降/);
  assert.match(about.snapshot ?? "", /热榜月榜（全部、真人、AI）只有 2026-11，没有上一期，不写升降/);
  assert.doesNotMatch(about.snapshot ?? "", /首次上榜 30/);
  assert.equal(about.latestDate, null);
});

test("green bubble downloads keep the public json bytes", async () => {
  const board = dataset("board_daily", [boardRow({})]);
  const catalog = dataset("catalog", [catalogRow({})]);
  const tags = dataset("tag_daily", []);
  const dramas = dataset("drama_daily", [{ 日期: "2026-12-11", playletId: "1001", 剧名: "日榜剧" }]);
  const overview = { dataset: "overview", version: 1, total: 0, summary: { boardCount: 0, comparableBoardCount: 0, dramaCount: 1 }, data: [] };
  const files: Record<string, string> = {
    "board_daily.json": JSON.stringify(board),
    "catalog.json": JSON.stringify(catalog),
    "tag_daily.json": JSON.stringify(tags),
    "drama_daily.json": JSON.stringify(dramas),
    "overview.json": JSON.stringify(overview),
  };
  setLppdjGetter(async (url) => {
    const name = url.split("/").pop() ?? "";
    const body = files[name];
    return body ? { status: 200, body } : { status: 404, body: "" };
  });
  try {
    const loaded = await loadLppdj();
    assert.equal(loaded.ok, true);
    const listing = lppDownloadFiles();
    assert.deepEqual(listing.map((file) => file.href), [
      "/api/drama-boards/lppdj/files/board_daily.json",
      "/api/drama-boards/lppdj/files/catalog.json",
      "/api/drama-boards/lppdj/files/drama_daily.json",
      "/api/drama-boards/lppdj/files/tag_daily.json",
      "/api/drama-boards/lppdj/files/overview.json",
    ]);
    assert.equal(listing[0]?.rows, 1);
    assert.match(listing[2]?.desc ?? "", /2026-12-11/);
    assert.equal(lppDownloadBody("catalog.json")?.body, files["catalog.json"]);
    assert.equal(lppDownloadBody("../catalog.json"), null);
    assert.equal(lppDownloadBody("hongguo.csv"), null);
  } finally {
    clearLppdjCache();
    setLppdjGetter(null);
  }
});

test("trend lines keep collected issues of one board and do not plot peak heat", () => {
  const board = [
    boardRow({ 日期: "2026-12-09", 排名: "1", playletId: "6668643", 剧名: "东北虎宝闯豪门", 热度原文: "2.9亿", 热度: "293796232" }),
    boardRow({ 日期: "2026-12-10", 排名: "3", playletId: "6668643", 剧名: "东北虎宝闯豪门", 热度原文: "2.4亿", 热度: "249917561" }),
    boardRow({
      日期: "2026-12-09",
      筛选条件: JSON.stringify({ filterType: "2", popularType: "9", rankType: "day" }),
      排名: "1",
      playletId: "6668643",
      剧名: "东北虎宝闯豪门",
      热度原文: "2.9亿",
    }),
    boardRow({
      日期: "2026-12-10",
      筛选条件: JSON.stringify({ filterType: "2", popularType: "9", rankType: "day" }),
      排名: "3",
      playletId: "6668643",
      剧名: "东北虎宝闯豪门",
      热度原文: "2.4亿",
    }),
    boardRow({
      日期: "2026-11-30 ~ 2026-12-06",
      筛选条件: JSON.stringify({ filterType: "0", popularType: "9", rankType: "week" }),
      排名: "1",
      playletId: "6668643",
      剧名: "东北虎宝闯豪门",
      热度原文: "6.3亿",
    }),
    boardRow({ 日期: "2026-12-09", 排名: "1", playletId: "1001", 剧名: "日榜剧", 热度原文: "1亿" }),
    boardRow({ 日期: "2026-12-11", 排名: "4", playletId: "1001", 剧名: "日榜剧", 热度原文: "0.8亿" }),
    boardRow({ 日期: "2026-12-10", 筛选条件: JSON.stringify({ popularType: "6" }), playletId: "2305309", 剧名: "幸存的爱人", 排名: "3", 热度原文: "", 热度: "0" }),
    boardRow({ 日期: "2026-12-11", 筛选条件: JSON.stringify({ popularType: "6" }), playletId: "2305309", 剧名: "幸存的爱人", 排名: "1", 热度原文: "", 热度: "" }),
    boardRow({ 日期: "2026-12-11", 筛选条件: JSON.stringify({ popularType: "4" }), playletId: "2305309", 剧名: "幸存的爱人", 排名: "26", 热度原文: "", 热度: "" }),
  ];
  const catalog = [
    catalogRow({ playletId: "6668643", 剧名: "东北虎宝闯豪门", 绿泡泡最高热度: "6.3亿" }),
    catalogRow({ playletId: "2305309", 剧名: "幸存的爱人", 绿泡泡最高热度: "2442000", 简介: "一部有简介的剧。" }),
    catalogRow({ playletId: "1001", 剧名: "日榜剧" }),
    catalogRow({ playletId: "4001", 剧名: "只在剧库", 绿泡泡最高热度: "3.3亿" }),
  ];
  const snapshot = buildLppSnapshot(dataset("board_daily", board), dataset("catalog", catalog), "2026-12-11T00:00:00.000Z");
  assert.ok(snapshot);
  const tiger = lppDramaPayload(snapshot, "6668643");
  assert.ok(tiger);
  const tigerDay = tiger.trends?.find((series) => series.id === "hot:day:0");
  const tigerAi = tiger.trends?.find((series) => series.id === "hot:day:2");
  const tigerWeek = tiger.trends?.find((series) => series.id === "hot:week:0");
  assert.deepEqual(tigerDay?.points.map((point) => [point.period, point.rank, point.heatText, point.heat]), [
    ["2026-12-09", 1, "2.9亿", 290_000_000],
    ["2026-12-10", 3, "2.4亿", 240_000_000],
  ]);
  assert.equal(tigerAi?.points.length, 2);
  assert.notEqual(tigerAi?.id, tigerDay?.id);
  assert.deepEqual(tigerWeek?.points.map((point) => point.period), ["2026-11-30 ~ 2026-12-06"]);
  assert.equal(tigerWeek?.points[0]?.heatText, "6.3亿");
  assert.equal(tigerDay?.points.some((point) => point.heatText === "6.3亿"), false);
  const lover = lppDramaPayload(snapshot, "2305309");
  assert.ok(lover);
  assert.equal(lover.fields.find((field) => field.label === "历史最高热度")?.value, "244.2万");
  const reputation = lover.trends?.find((series) => series.id === "reputation");
  const newest = lover.trends?.find((series) => series.id === "newest");
  assert.deepEqual(reputation?.points.map((point) => [point.period, point.rank, point.heat, point.heatText]), [
    ["2026-12-10", 3, null, null],
    ["2026-12-11", 1, null, null],
  ]);
  assert.equal(newest?.points.length, 1);
  assert.equal(JSON.stringify(lover.trends).includes("244.2万"), false);
  assert.equal(lover.trends?.some((series) => series.points.some((point) => point.heat != null)), false);
  const gapped = lppDramaPayload(snapshot, "1001");
  assert.deepEqual(gapped?.trends?.find((series) => series.id === "hot:day:0")?.points.map((point) => point.period), ["2026-12-09", "2026-12-11"]);
  assert.equal(lppDramaPayload(snapshot, "4001")?.trends?.length, 0);
  assert.match(tiger.trendNote ?? "", /历史最高热度不画成逐日点/);
  assert.match(tiger.trendNote ?? "", /没有上一期的组合不补过去的点/);
});
