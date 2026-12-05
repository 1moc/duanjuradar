// Hema and Xifan snapshots: source order, no invented ranks, no playback URLs.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyHemaDetail, catalogFromHemaHome, hemaLibraryCategories, hemaListPayload, officialHemaWatchUrl,
  officialXifanWatchUrl, parsePartnerId, xifanLeaves, xifanListPayload, xifanShowsFromPage, emptyXifanCatalog,
  applyXifanDetail, xifanPublicId,
} from "../backend/partners.ts";

const home = {
  seoColumnVos: [
    { id: 3, name: "最新短剧", sort: 2, bookInfos: [{ bookId: "41000000002", bookName: "新剧", coverWap: "https://seoali.zqkanshu.com/a.jpg", followCount: "1.20万", totalChapterNum: "10", bookTypeThree: [{ id: 2, name: "都市" }] }] },
    { id: 1, name: "短剧推荐", sort: 1, bookInfos: [{ bookId: "41000000001", bookName: "推荐剧", coverWap: "https://evil.example/a.jpg", followCount: "5.84万", totalChapterNum: "91", bookTypeThree: [{ id: 1, name: "复仇" }], introduction: "简介" }] },
    { id: 4, name: "短剧精选", sort: 3, bookInfos: [] },
  ],
  typeThreeList: [{ name: "全部" }, { name: "复仇", typeThreeIds: [1] }, { name: "都市", typeThreeIds: [2] }],
};

test("hema columns keep source order and do not invent ranks or off-site covers", () => {
  const catalog = catalogFromHemaHome(home, "2026-12-05T14:01:00+08:00");
  assert.ok(catalog);
  assert.deepEqual(catalog.columns.map((column) => column.name), ["短剧推荐", "最新短剧", "短剧精选"]);
  const list = hemaListPayload(catalog, "");
  assert.equal(list.board.label, "推荐榜");
  assert.equal(list.board.ranked, false);
  assert.equal(list.board.rows[0]?.id, "hm.41000000001");
  assert.equal(list.board.rows[0]?.follow, "5.84万");
  assert.equal("rank" in (list.board.rows[0] ?? {}), false);
  assert.equal(catalog.books["41000000001"]?.cover, null);
  assert.equal(officialHemaWatchUrl("41000000001"), "https://www.kuaikaw.cn/drama/41000000001");
  assert.deepEqual(hemaLibraryCategories(catalog), ["复仇", "都市"]);
});

test("hema detail keeps chapter likes and drops video files", () => {
  const catalog = catalogFromHemaHome(home, "2026-12-05T14:01:00+08:00")!;
  applyHemaDetail(catalog, {
    bookInfoVo: { bookId: "41000000001", bookName: "推荐剧", followCount: "5.84万", totalChapterNum: "2" },
    chapterList: [
      { chapterIndex: 1, chapterName: "第一集", likeNum: 274, videoStarsNum: "5.17万", isCharge: "0", chapterVideoVo: { mp4: "https://cdn.example/a.mp4", m3u8: "https://cdn.example/a.m3u8" } },
    ],
  });
  const chapter = catalog.books["41000000001"]?.chapters?.[0];
  assert.equal(chapter?.likeNum, 274);
  assert.equal(chapter?.videoStarsNum, "5.17万");
  assert.equal(JSON.stringify(chapter).includes("mp4"), false);
  assert.equal(JSON.stringify(chapter).includes("m3u8"), false);
});

test("xifan leaves, source order and source plus duanjuId stay distinct", () => {
  const genres = xifanLeaves({
    elements: [{ contents: [{ categoryItemVo: { oppoCategory: "推荐", subCategories: [
      { categoryId: 68, oppoCategory: "现代", version: 1 },
      { categoryId: 68, oppoCategory: "都市", version: 1 },
    ] } }] }],
  });
  assert.deepEqual(genres.map((genre) => genre.name), ["现代", "都市"]);
  const catalog = emptyXifanCatalog("2026-12-05T14:01:00+08:00", genres);
  const shows = xifanShowsFromPage({
    elements: [{ contents: [
      { duanjuVo: { source: "huabo", duanjuId: "hb1", title: "同名", playViewText: "185.8万", bingeWatchNumber: 7070, categories: ["都市"], jumpUrl: "", currentEpisode: { playUrl: "https://dj.youlishipin.com/duanju/video302?x=1" } } },
      { duanjuVo: { source: "jiuzhou", duanjuId: "hb1", title: "同名", playViewText: "10万热度", bingeWatchNumber: 3, categories: ["都市"] } },
    ] }],
  });
  catalog.lists[1] = { name: "都市", ids: shows.map((show) => xifanPublicId(show.source, show.duanjuId)) };
  for (const show of shows) catalog.shows[xifanPublicId(show.source, show.duanjuId)] = show;
  const list = xifanListPayload(catalog, "都市", null);
  assert.equal(list.board.ranked, false);
  assert.deepEqual(list.board.rows.map((row) => [row.provider, row.externalId, row.heatText, row.binge]), [
    ["huabo", "hb1", "185.8万", 7070],
    ["jiuzhou", "hb1", "10万热度", 3],
  ]);
  assert.equal(list.board.rows[0]?.id, "xf.huabo.hb1");
  assert.equal(officialXifanWatchUrl(""), null);
  assert.equal(officialXifanWatchUrl("https://dj.youlishipin.com/duanju/video302?source=huabo"), null);
  assert.equal(JSON.stringify(catalog.shows).includes("playUrl"), false);
  assert.equal(parsePartnerId("xf.huabo.hb1")?.platform, "xifan");
});

test("xifan detail drops episode play urls", () => {
  const catalog = emptyXifanCatalog("2026-12-05T14:01:00+08:00", [{ categoryId: 1, name: "都市", version: 1 }]);
  applyXifanDetail(catalog, {
    source: "huabo",
    duanjuId: "hb1",
    title: "雷霆归来",
    playViewText: "185.8万",
    bingeWatchNumber: 7070,
    jumpUrl: "",
    episodeList: [{ index: 1, title: "第1集", likeNum: 14154, videoDuration: 69, playUrl: "https://dj.youlishipin.com/a.mp4", unlock: true }],
  });
  const show = catalog.shows["xf.huabo.hb1"];
  assert.equal(show?.episodes?.[0]?.likeNum, 14154);
  assert.equal(show?.episodes?.[0]?.duration, 69);
  assert.equal(JSON.stringify(show).includes("playUrl"), false);
  assert.equal(JSON.stringify(show).includes(".mp4"), false);
});
