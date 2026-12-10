// Boards on MCP, the agent Markdown address, and /feed/boards.xml.
// Ranked charts keep official places. Recommendation, topics, Hema, and Xifan do not
// get places. A missing measurement stays missing, and Douyin cover URLs are left out.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { MCP_TOOLS, mcpToolName } from "@aihot/contracts/mcp";
import { closeDb } from "@aihot/backend/db";
import { stopBoss } from "@aihot/backend/jobs/queue";
import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { buildApp } from "../../../apps/api/src/app.ts";
import { boardsFeedXml, readBoard, type BoardOk } from "../backend/agent-boards.ts";
import { clearDramaBoardsCache, setDramaBoardsGetter, type JsonGetter } from "../backend/client.ts";
import { clearDouyinCache, setDouyinGetter } from "../backend/douyin.ts";
import {
  XIFAN_SOURCE_URL, catalogFromHemaHome, clearPartnerCatalogs, setHemaCatalog, setXifanCatalog, xifanPublicId,
  type XifanCatalog,
} from "../backend/partners.ts";

installModules(SERVER_MODULES);
const app = await buildApp();
const TOOL = mcpToolName("get_boards");

function hongguoRows() {
  return Array.from({ length: 12 }, (_, i) => ({
    id: `row-${i + 1}`,
    rank: i + 1,
    title: i === 0 ? "没有热度" : `热播第${i + 1}部`,
    tags: i === 0 ? [] : ["都市"],
    delta: null,
    ...(i === 0 ? {} : { heat: 1000 - i, fav: i === 1 ? 0 : 20 }),
  }));
}

const boardsBody = JSON.stringify({
  date: "2026-11-22",
  prev_date: "2026-11-21",
  boards: {
    hot: { label: "热播榜", date: "2026-11-22", rows: hongguoRows(), dropped: [], summary: { count: 12 } },
    real: {
      label: "真人剧热播榜", date: "2026-11-22",
      rows: [{ id: "real-1", rank: 1, title: "真人一部", tags: [], heat: 5 }],
      dropped: [], summary: { count: 1 },
    },
  },
});

const getter: JsonGetter = async (url) => {
  const name = url.split("/").pop() ?? "";
  return name === "boards.json" ? { status: 200, body: boardsBody } : { status: 404, body: "" };
};

function series(id: string, name: string, extra: Record<string, unknown> = {}) {
  return { series_id: id, series_name: name, ...extra };
}

const hotBody = JSON.stringify({
  status_code: 0,
  series_infos: [series("7447840066937817101", "热门缺热度", {
    stats: { total_episode: 8 },
    cover_url: { url_list: ["https://p3-sign.douyinpic.com/obj/hot.jpg"] },
    share_info: { share_url: "https://www.iesdouyin.com/share/playlet/detail/7447840066937817101/?schema_type=43&object_id=7447840066937817101&from_ssr=1" },
  })],
});
const newBody = JSON.stringify({
  status_code: 0,
  series_infos: [series("7466367683592718301", "新剧甲", {
    cover_url: { url_list: ["https://p3-sign.douyinpic.com/obj/new.jpg"] },
  })],
});
const suggestionBody = JSON.stringify({
  status_code: 0,
  series_infos: [series("7375018603420878859", "短剧 · 金猪玉叶", {
    stats: { collect_vv: 0 },
    cover_url: { url_list: ["https://p3-sign.douyinpic.com/obj/suggest.jpg"] },
  })],
});
const topicBody = JSON.stringify({
  status_code: 0,
  series_topic_cards: [{
    topic_name: "六月好剧安利",
    series_infos: [series("7367693379716515850", "短剧 · 重启灿烂人生", {
      cover_url: { url_list: ["https://p3-sign.douyinpic.com/obj/topic.jpg"] },
    })],
  }],
});

const hemaHome = {
  seoColumnVos: [
    { id: 1, name: "短剧推荐", sort: 1, bookInfos: [{ bookId: "41000000001", bookName: "推荐剧", coverWap: "https://evil.example/a.jpg", followCount: "5.84万", totalChapterNum: "91", bookTypeThree: [{ id: 1, name: "复仇" }] }] },
    { id: 3, name: "最新短剧", sort: 2, bookInfos: [{ bookId: "41000000002", bookName: "新剧", coverWap: "https://seoali.zqkanshu.com/a.jpg", followCount: "1.20万", totalChapterNum: "10", bookTypeThree: [{ id: 2, name: "都市" }] }] },
  ],
  typeThreeList: [],
};

const xifanId = xifanPublicId("oppo", "10086");
const xifan: XifanCatalog = {
  fetchedAt: "2026-12-06T10:00:00+08:00",
  sourceUrl: XIFAN_SOURCE_URL,
  genres: [{ categoryId: 1, name: "都市", version: 1 }],
  lists: [{ name: "都市", ids: [xifanId] }],
  shows: {
    [xifanId]: {
      source: "oppo", duanjuId: "10086", title: "西饭都市剧", cover: null, desc: null, total: null,
      updateStatus: null, categories: ["都市"], tags: [], playViewText: null, bingeWatchNumber: null,
      actors: [], qualification: null, jumpUrl: null,
    },
  },
  officialSite: null,
};

function ok(result: Awaited<ReturnType<typeof readBoard>>): BoardOk {
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error("board was not available");
  return result;
}

before(() => {
  setDramaBoardsGetter(getter);
  clearDramaBoardsCache();
  setDouyinGetter(async (url) => {
    const body = url.includes("suggestion") ? suggestionBody
      : url.includes("topic/cards") ? topicBody
      : url.includes("billboard_type=2") ? newBody
      : hotBody;
    return { status: 200, body };
  });
  clearDouyinCache();
  const hema = catalogFromHemaHome(hemaHome, "2026-12-05T14:01:00+08:00");
  assert.ok(hema);
  setHemaCatalog(hema);
  setXifanCatalog(xifan);
});

after(async () => {
  setDramaBoardsGetter(null);
  clearDramaBoardsCache();
  setDouyinGetter(null);
  clearDouyinCache();
  clearPartnerCatalogs();
  await app.close();
  installModules([]);
  await stopBoss();
  await closeDb();
});

test("ranked charts keep official places and missing metrics stay missing", async () => {
  const hot = ok(await readBoard({ platform: "hongguo", list: "hot", limit: 12 }));
  assert.equal(hot.name, "红果热播榜");
  assert.equal(hot.ranked, true);
  assert.equal(hot.date, "2026-11-22");
  assert.equal(hot.items[0]?.title, "没有热度");
  assert.equal(hot.items[0]?.rank, 1);
  assert.equal("heat" in hot.items[0]!, false);
  assert.equal(hot.items[1]?.fav, 0);
  assert.equal(hot.items[1]?.heat, 999);
  assert.equal(ok(await readBoard({ platform: "hongguo" })).items.length, 10);
  assert.equal(ok(await readBoard({ platform: "hongguo", list: "real" })).name, "真人剧热播榜");

  const douyinHot = ok(await readBoard({ platform: "douyin", list: "hot" }));
  assert.equal(douyinHot.ranked, true);
  assert.equal(douyinHot.items[0]?.rank, 1);
  assert.equal(douyinHot.items[0]?.episodes, 8);
  assert.equal("heat" in douyinHot.items[0]!, false);
  assert.equal("play_vv" in douyinHot.items[0]!, false);
  assert.equal("cover" in douyinHot.items[0]!, false);
  assert.equal(JSON.stringify(douyinHot).includes("douyinpic.com"), false);
  assert.match(String(douyinHot.items[0]?.url), /iesdouyin\.com/);
  assert.equal(ok(await readBoard({ platform: "douyin", list: "new" })).items[0]?.rank, 1);

  for (const args of [
    { platform: "douyin" as const, list: "suggest" },
    { platform: "douyin" as const, list: "topic", topic: "六月好剧安利" },
  ]) {
    const board = ok(await readBoard(args));
    assert.equal(board.ranked, false);
    assert.equal(board.order, "source");
    assert.equal("rank" in board.items[0]!, false);
    assert.equal("cover" in board.items[0]!, false);
    assert.equal(JSON.stringify(board).includes("douyinpic.com"), false);
  }
  const suggest = ok(await readBoard({ platform: "douyin", list: "suggest" }));
  assert.equal(suggest.items[0]?.fav, 0);
  assert.equal("play_vv" in suggest.items[0]!, false);
  assert.equal("heat" in suggest.items[0]!, false);
  const missingTopic = await readBoard({ platform: "douyin", list: "topic", topic: "不存在的专题" });
  assert.equal(missingTopic.ok, false);

  const hema = ok(await readBoard({ platform: "hema" }));
  assert.equal(hema.ranked, false);
  assert.equal(hema.name, "河马推荐榜");
  assert.equal("rank" in hema.items[0]!, false);
  assert.equal(hema.items[0]?.follow, "5.84万");
  assert.equal("cover" in hema.items[0]!, false);
  const hemaByLabel = ok(await readBoard({ platform: "hema", list: "推荐榜" }));
  assert.equal(hemaByLabel.items[0]?.title, "推荐剧");

  const xifanBoard = ok(await readBoard({ platform: "xifan", genre: "都市" }));
  assert.equal(xifanBoard.ranked, false);
  assert.equal(xifanBoard.name, "西饭·都市");
  assert.equal("rank" in xifanBoard.items[0]!, false);
  assert.equal("binge" in xifanBoard.items[0]!, false);
  assert.equal("heatText" in xifanBoard.items[0]!, false);
  assert.equal(xifanBoard.items[0]?.provider, "oppo");
  assert.equal(xifanBoard.items[0]?.externalId, "10086");
});

test("the boards feed publishes one item per board per day and caps the body at 10", async () => {
  const xml = await boardsFeedXml();
  assert.match(xml, /<guid isPermaLink="false">hongguo-hot-2026-11-22<\/guid>/);
  assert.match(xml, /<guid isPermaLink="false">hongguo-real-2026-11-22<\/guid>/);
  assert.match(xml, /<guid isPermaLink="false">douyin-hot-\d{4}-\d{2}-\d{2}<\/guid>/);
  assert.match(xml, /<guid isPermaLink="false">douyin-suggest-\d{4}-\d{2}-\d{2}<\/guid>/);
  assert.match(xml, /<guid isPermaLink="false">douyin-topic-六月好剧安利-\d{4}-\d{2}-\d{2}<\/guid>/);
  assert.match(xml, /<guid isPermaLink="false">hema-短剧推荐-2026-12-05<\/guid>/);
  assert.match(xml, /<guid isPermaLink="false">xifan-都市-2026-12-06<\/guid>/);
  assert.equal(xml.includes("douyinpic.com"), false);
  assert.equal(xml.includes("热播第11部"), false);
  assert.equal(xml.includes("热播第12部"), false);
  assert.equal(xml.includes("热播第10部"), true);
  const items = xml.split("<item>").slice(1);
  const hongguo = items.find((item) => item.includes("hongguo-hot-"));
  const suggest = items.find((item) => item.includes("douyin-suggest-"));
  const hema = items.find((item) => item.includes("hema-短剧推荐-"));
  assert.ok(hongguo && suggest && hema);
  assert.match(hongguo, /官方名次/);
  assert.match(hongguo, /第 1 名/);
  assert.equal(hongguo.includes("按来源顺序"), false);
  assert.match(suggest, /按来源顺序/);
  assert.equal(suggest.includes("第 1 名"), false);
  assert.match(hema, /按来源顺序/);
  assert.equal(hema.includes("第 1 名"), false);
});

test("HTTP publishes the feed and the default Markdown board, and MCP lists the tool", async () => {
  const feed = await app.inject({ method: "GET", url: "/feed/boards.xml" });
  assert.equal(feed.statusCode, 200);
  assert.match(String(feed.headers["content-type"]), /rss/);
  assert.match(feed.body, /hongguo-hot-2026-11-22/);
  const cached = await app.inject({ method: "GET", url: "/feed/boards.xml", headers: { "if-none-match": String(feed.headers.etag) } });
  assert.equal(cached.statusCode, 304);

  const page = await app.inject({ method: "GET", url: "/api/v1/agent/boards" });
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /红果热播榜/);
  assert.match(page.body, /没有热度/);
  assert.equal(page.body.includes("热播第11部"), false);
  assert.equal(page.body.includes("热度 0"), false);
  assert.equal((await app.inject({ method: "GET", url: "/api/v1/agent/boards?platform=douyin" })).statusCode, 400);
  assert.match((await app.inject({ method: "GET", url: "/api/v1/agent" })).body, /短剧榜单/);

  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const client = new Client({ name: "boards-check", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`${address}/api/mcp`)));
    const listed = await client.listTools();
    assert.equal(listed.tools.length, MCP_TOOLS.length + 1);
    assert.ok(listed.tools.some((tool) => tool.name === TOOL));
    const result = await client.callTool({ name: TOOL, arguments: { platform: "douyin", list: "suggest" } });
    assert.notEqual(result.isError, true);
    const structured = result.structuredContent as { ok?: boolean; ranked?: boolean; items?: Array<Record<string, unknown>> };
    assert.equal(structured.ok, true);
    assert.equal(structured.ranked, false);
    assert.equal("rank" in (structured.items?.[0] ?? {}), false);
    assert.equal(structured.items?.[0]?.fav, 0);
    assert.equal(JSON.stringify(structured).includes("douyinpic.com"), false);
  } finally {
    await client.close();
  }
});
