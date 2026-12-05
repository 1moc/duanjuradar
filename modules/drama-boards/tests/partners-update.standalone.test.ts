// Hema and Xifan scheduled refresh: merge, ingest, pagination, no invented metrics, no other platform.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, watch, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { beijingIso } from "@aihot/contracts/time";
import { HEMA_SOURCE_URL, XIFAN_SOURCE_URL, xifanDramaPayload, type HemaBook, type HemaCatalog, type XifanCatalog, type XifanShow } from "../backend/partners.ts";
import {
  allowedPartnerUrl, hemaBrowseUrl, mergeHemaBook, mergeXifanShow, partnerHeaders, runPartners, stampOf,
  type PartnerFetch,
} from "../backend/partners-update.ts";

const AT = new Date("2026-12-05T03:00:00.000Z");
const AT_ISO = "2026-12-05T11:00:00.000+08:00";
const LATER = new Date("2026-12-05T14:00:00.000Z");
const LATER_ISO = "2026-12-05T22:00:00.000+08:00";
const SCRIPT = path.join(path.dirname(new URL(import.meta.url).pathname), "../scripts/partners_update.sh");

function nextHtml(pageProps: unknown): string {
  return `<!doctype html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps } })}</script>`;
}

function hemaRow(id: string, name: string, extra: Record<string, unknown> = {}) {
  return {
    bookId: id,
    bookName: name,
    coverWap: "https://seoali.zqkanshu.com/a.jpg",
    introduction: `${name}的简介`,
    bookTypeThree: [{ id: 1, name: "都市" }],
    totalChapterNum: "10",
    ...extra,
  };
}

function xifanPage(shows: Array<Record<string, unknown>>, offset: number, hasMore: boolean) {
  return { elements: [{ contents: shows.map((duanjuVo) => ({ duanjuVo })) }], offset, hasMore };
}

function xifanRow(source: string, duanjuId: string, title: string, extra: Record<string, unknown> = {}) {
  return {
    source,
    duanjuId,
    title,
    coverImageUrl: "https://img.heytapimage.com/a.jpg",
    categories: ["都市"],
    ...extra,
  };
}

function homePage() {
  return {
    seoColumnVos: [
      { id: 3, name: "最新短剧", sort: 2, bookInfos: [hemaRow("41000000002", "新剧", { followCount: "6710" })] },
      { id: 1, name: "短剧推荐", sort: 1, bookInfos: [hemaRow("41000000001", "推荐剧")] },
    ],
    typeThreeList: [{ name: "全部" }, { name: "复仇" }, { name: "都市" }],
  };
}

function categoryPage() {
  return {
    hasMore: true,
    elements: [{ contents: [{ categoryItemVo: { oppoCategory: "推荐", subCategories: [
      { categoryId: 68, oppoCategory: "现代", version: 1 },
      { categoryId: 68, oppoCategory: "都市", version: 1 },
    ] } }] }],
  };
}

const hemaPrev = (): HemaCatalog => ({
  fetchedAt: "2026-12-04T11:00:00.000+08:00",
  sourceUrl: HEMA_SOURCE_URL,
  columns: [{ id: 9, name: "旧栏目", bookIds: ["41000000001", "41000000999"] }],
  genres: ["都市"],
  books: {
    "41000000001": book("41000000001", "旧名", { followCount: "5.84万", episodes: 8, actor: "甲" }),
    "41000000999": book("41000000999", "保留剧", { followCount: "9万" }),
  },
});

const xifanPrev = (): XifanCatalog => ({
  fetchedAt: "2026-12-04T11:00:00.000+08:00",
  sourceUrl: XIFAN_SOURCE_URL,
  genres: [
    { categoryId: 68, name: "现代", version: 1 },
    { categoryId: 68, name: "都市", version: 1 },
  ],
  lists: [
    { name: "现代", ids: ["xf.huabo.hb1", "xf.huabo.old"] },
    { name: "都市", ids: [] },
  ],
  shows: {
    "xf.huabo.hb1": show("huabo", "hb1", "旧标题", { bingeWatchNumber: 50, playViewText: "185.8万", points: [{ at: "2026-12-04T11:00:00.000+08:00", bingeWatchNumber: 50 }] }),
    "xf.huabo.hb2": show("huabo", "hb2", "无热度", { bingeWatchNumber: 7 }),
    "xf.huabo.old": show("huabo", "old", "旧片", { bingeWatchNumber: 4 }),
  },
  officialSite: "https://www.youlishipin.com/",
});

function book(id: string, title: string, extra: Partial<HemaBook> = {}): HemaBook {
  return {
    bookId: id,
    title,
    cover: "https://seoali.zqkanshu.com/old.jpg",
    introduction: "旧简介",
    tags: [{ id: 1, name: "都市" }],
    episodes: 8,
    followCount: null,
    actor: null,
    actress: null,
    statusDesc: null,
    ...extra,
  };
}

function show(source: string, duanjuId: string, title: string, extra: Partial<XifanShow> = {}): XifanShow {
  return {
    source,
    duanjuId,
    title,
    cover: "https://img.heytapimage.com/old.jpg",
    desc: null,
    total: 8,
    updateStatus: null,
    categories: ["都市"],
    tags: [],
    playViewText: null,
    bingeWatchNumber: null,
    actors: [],
    qualification: null,
    jumpUrl: null,
    ...extra,
  };
}

function seed(dir: string, hema: HemaCatalog, xifan: XifanCatalog) {
  writeJson(path.join(dir, "hema", "catalog.json"), hema);
  writeJson(path.join(dir, "xifan", "catalog.json"), xifan);
  writeJson(path.join(dir, "douyin", "catalog.json"), { series: { "7447840066937817100": { title: "抖音保留" } } });
  writeJson(path.join(dir, "hongguo", "status.json"), { latest_date: "2026-12-05" });
}

function writeJson(file: string, value: unknown) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value)}\n`);
}

function successFetch(urls: string[], options: { browse2?: "fail"; modern2?: "fail"; category?: "fail"; details?: boolean }): PartnerFetch {
  return async (url) => {
    urls.push(url);
    assert.equal(allowedPartnerUrl(url), true);
    assert.equal(/X-Bogus|a_bogus|msToken|novelcatch/i.test(url), false);
    const parsed = new URL(url);
    if (parsed.hostname === "www.kuaikaw.cn" && (parsed.pathname === "/" || parsed.pathname === "")) {
      return { status: 200, text: nextHtml(homePage()) };
    }
    if (parsed.pathname === "/browse/0/1") {
      return { status: 200, text: nextHtml({ bookList: [hemaRow("41000000001", "推荐剧"), hemaRow("41000000003", "浏览新剧", { coverWap: "https://evil.example/a.jpg" })], page: 1, pages: 450, typeThreeList: [{ name: "都市" }] }) };
    }
    if (parsed.pathname === "/browse/0/2") {
      if (options.browse2 === "fail") throw new Error("gateway timeout");
      return { status: 200, text: nextHtml({ bookList: [hemaRow("41000000004", "第二页", { followCount: "2万" })], page: 2, pages: 450 }) };
    }
    if (parsed.pathname === "/browse/0/3") {
      return { status: 200, text: nextHtml({ bookList: [], page: 3, pages: 0 }) };
    }
    if (parsed.pathname.startsWith("/drama/")) {
      assert.equal(options.details, true);
      const id = parsed.pathname.split("/").pop()!;
      return { status: 200, text: nextHtml({
        bookInfoVo: { bookId: id, bookName: id === "41000000001" ? "推荐剧" : "详情", totalChapterNum: "2" },
        chapterList: id === "41000000001" ? [{ chapterIndex: 1, chapterName: "第一集", likeNum: 274, videoStarsNum: "5.17万", isCharge: "0", chapterVideoVo: { mp4: "https://cdn.example/a.mp4", m3u8: "https://cdn.example/a.m3u8" } }] : [],
      }) };
    }
    if (parsed.searchParams.get("reqType") === "duanjuCategory") {
      if (options.category === "fail") throw new Error("category down");
      return { status: 200, text: JSON.stringify({ ret: 0, result: categoryPage() }) };
    }
    if (parsed.searchParams.get("reqType") === "aggregationPage") {
      const name = parsed.searchParams.get("categoryNames");
      const offset = parsed.searchParams.get("offset");
      if (name === "现代" && offset === "0") {
        return { status: 200, text: JSON.stringify({ ret: 0, result: xifanPage([
          xifanRow("huabo", "hb1", "新标题", { bingeWatchNumber: 100 }),
          xifanRow("jiuzhou", "jz1", "新入库"),
        ], 30, true) }) };
      }
      if (name === "现代" && offset === "30") {
        if (options.modern2 === "fail") throw new Error("504");
        return { status: 200, text: JSON.stringify({ ret: 0, result: xifanPage([
          xifanRow("huabo", "hb1", "新标题", { bingeWatchNumber: 100 }),
          xifanRow("huabo", "hb2", "无热度"),
        ], 60, false) }) };
      }
      if (name === "都市" && offset === "0") {
        return { status: 200, text: JSON.stringify({ ret: 0, result: xifanPage([
          xifanRow("lbkz", "lb1", "都市剧", { bingeWatchNumber: 3, playViewText: "10万热度" }),
        ], 15, false) }) };
      }
    }
    if (parsed.pathname.endsWith("/getDuanjuInfo")) {
      assert.equal(options.details, true);
      const source = parsed.searchParams.get("source");
      const duanjuId = parsed.searchParams.get("duanjuId");
      return { status: 200, text: JSON.stringify({ ret: 0, result: {
        source,
        duanjuId,
        title: duanjuId === "hb1" ? "新标题" : "详情",
        episodeList: source === "huabo" && duanjuId === "hb1" ? [{ index: 1, title: "第1集", likeNum: 14154, videoDuration: 69, playUrl: "https://dj.youlishipin.com/a.mp4", unlock: true }] : [],
      } }) };
    }
    if (url === "https://www.youlishipin.com/") return { status: 200, text: "<html>西饭短剧 youlishipin</html>" };
    throw new Error(`unexpected ${url}`);
  };
}

test("missing metrics stay absent and a real binge point is appended without backfill", () => {
  const kept = mergeHemaBook(book("41000000001", "旧名", { followCount: "5.84万" }), book("41000000001", "新名", { followCount: null, episodes: 12 }));
  assert.equal(kept.followCount, "5.84万");
  assert.equal(kept.episodes, 12);
  assert.equal("rank" in kept, false);
  const fresh = mergeHemaBook(undefined, book("41000000003", "新", { followCount: null, cover: null }));
  assert.equal(fresh.followCount, null);
  assert.equal(fresh.cover, null);
  const explicit = mergeXifanShow(undefined, show("huabo", "zero", "零", { bingeWatchNumber: 0 }), AT_ISO);
  assert.equal(explicit.bingeWatchNumber, 0);
  assert.equal(explicit.points?.[0]?.bingeWatchNumber, 0);
  const omitted = mergeXifanShow(
    show("huabo", "hb2", "无热度", { bingeWatchNumber: 7, points: [{ at: "2026-12-04T11:00:00.000+08:00", bingeWatchNumber: 7 }] }),
    show("huabo", "hb2", "无热度", { bingeWatchNumber: null }),
    AT_ISO,
  );
  assert.equal(omitted.bingeWatchNumber, 7);
  assert.deepEqual(omitted.points?.map((point) => point.at), ["2026-12-04T11:00:00.000+08:00"]);
  const again = mergeXifanShow(omitted, show("huabo", "hb2", "无热度", { bingeWatchNumber: null }), AT_ISO);
  assert.equal(again.points?.length, 1);
});

test("pagination walks every official page, refreshes stored titles, and ingests new ones", async () => {
  assert.equal(beijingIso(AT), AT_ISO);
  const dir = mkdtempSync(path.join(tmpdir(), "partners-"));
  try {
    seed(dir, hemaPrev(), xifanPrev());
    const douyinBefore = readFileSync(path.join(dir, "douyin", "catalog.json"), "utf8");
    const hongguoBefore = readFileSync(path.join(dir, "hongguo", "status.json"), "utf8");
    const urls: string[] = [];
    const first = await runPartners({ fetch: successFetch(urls, { details: true }), dest: dir, now: AT, details: true });
    assert.equal(first.fetchedAt, AT_ISO);
    assert.deepEqual(first.hema.errors, []);
    assert.deepEqual(first.xifan.errors, []);
    assert.equal(first.hema.browseComplete, true);
    assert.equal(first.hema.browsePages, 2);
    assert.equal(first.hema.updated, 1);
    assert.equal(first.hema.ingested, 3);
    assert.equal(first.xifan.updated, 2);
    assert.equal(first.xifan.ingested, 2);
    assert.deepEqual(urls.filter((url) => url.includes("/browse/0/")), [1, 2, 3].map((page) => hemaBrowseUrl(page)));
    const modern = urls.filter((url) => url.includes("aggregationPage") && url.includes(encodeURIComponent("现代")));
    assert.deepEqual(modern.map((url) => new URL(url).searchParams.get("offset")), ["0", "30"]);
    assert.equal(urls.filter((url) => url.includes("duanjuCategory")).length, 1);
    assert.equal(urls.some((url) => url.includes("offset=60")), false);

    const hema = JSON.parse(readFileSync(path.join(dir, "hema", "catalog.json"), "utf8")) as HemaCatalog;
    assert.equal(hema.fetchedAt, AT_ISO);
    assert.deepEqual(hema.columns.map((column) => column.name), ["短剧推荐", "最新短剧"]);
    assert.deepEqual(hema.columns[0]?.bookIds, ["41000000001"]);
    assert.equal(hema.books["41000000001"]?.title, "推荐剧");
    assert.equal(hema.books["41000000001"]?.followCount, "5.84万");
    assert.equal(hema.books["41000000001"]?.chapters?.[0]?.likeNum, 274);
    assert.equal(hema.books["41000000003"]?.followCount, null);
    assert.equal(hema.books["41000000003"]?.cover, null);
    assert.equal(hema.books["41000000002"]?.followCount, "6710");
    assert.equal(hema.books["41000000999"]?.title, "保留剧");
    assert.equal(hema.books["41000000999"]?.followCount, "9万");
    assert.equal(hema.columns.some((column) => column.bookIds.includes("41000000999")), false);
    assert.equal("rank" in (hema.books["41000000003"] ?? {}), false);
    const hemaJson = JSON.stringify(hema);
    assert.equal(hemaJson.includes(".mp4"), false);
    assert.equal(hemaJson.includes("m3u8"), false);
    assert.equal(existsSync(path.join(dir, "hema", "snapshots", `${stampOf(AT_ISO)}.json`)), true);

    const xifan = JSON.parse(readFileSync(path.join(dir, "xifan", "catalog.json"), "utf8")) as XifanCatalog;
    assert.deepEqual(xifan.lists.map((list) => list.name), ["现代", "都市"]);
    assert.deepEqual(xifan.lists[0]?.ids, ["xf.huabo.hb1", "xf.jiuzhou.jz1", "xf.huabo.hb2"]);
    assert.deepEqual(xifan.lists[1]?.ids, ["xf.lbkz.lb1"]);
    const hb1 = xifan.shows["xf.huabo.hb1"]!;
    assert.equal(hb1.title, "新标题");
    assert.equal(hb1.bingeWatchNumber, 100);
    assert.equal(hb1.playViewText, "185.8万");
    assert.deepEqual(hb1.points?.map((point) => point.at), ["2026-12-04T11:00:00.000+08:00", AT_ISO]);
    assert.equal(hb1.points?.[1]?.bingeWatchNumber, 100);
    assert.equal(hb1.points?.[1]?.playViewText, undefined);
    assert.equal(hb1.episodes?.[0]?.likeNum, 14154);
    assert.equal(xifan.shows["xf.huabo.hb2"]?.bingeWatchNumber, 7);
    assert.deepEqual(xifan.shows["xf.huabo.hb2"]?.points, undefined);
    assert.equal(xifan.shows["xf.jiuzhou.jz1"]?.bingeWatchNumber, null);
    assert.equal(xifan.shows["xf.jiuzhou.jz1"]?.points, undefined);
    assert.equal(xifan.shows["xf.huabo.old"]?.title, "旧片");
    assert.equal(xifan.officialSite, "https://www.youlishipin.com/");
    const payload = xifanDramaPayload(xifan, hb1);
    assert.deepEqual(payload.points.map((point) => point.binge), [50, 100]);
    assert.equal(JSON.stringify(payload).includes("playUrl"), false);
    assert.equal(JSON.stringify(xifan).includes(".mp4"), false);
    assert.equal(readFileSync(path.join(dir, "douyin", "catalog.json"), "utf8"), douyinBefore);
    assert.equal(readFileSync(path.join(dir, "hongguo", "status.json"), "utf8"), hongguoBefore);

    const secondUrls: string[] = [];
    const second = await runPartners({ fetch: successFetch(secondUrls, { details: true }), dest: dir, now: LATER, details: true });
    assert.equal(second.fetchedAt, LATER_ISO);
    assert.equal(second.hema.ingested, 0);
    assert.equal(second.xifan.ingested, 0);
    const after = JSON.parse(readFileSync(path.join(dir, "xifan", "catalog.json"), "utf8")) as XifanCatalog;
    assert.deepEqual(after.shows["xf.huabo.hb1"]?.points?.map((point) => point.at), ["2026-12-04T11:00:00.000+08:00", AT_ISO, LATER_ISO]);
    const third = await runPartners({ fetch: successFetch([], { details: true }), dest: dir, now: LATER, details: true });
    assert.equal(third.xifan.ingested, 0);
    const same = JSON.parse(readFileSync(path.join(dir, "xifan", "catalog.json"), "utf8")) as XifanCatalog;
    assert.equal(same.shows["xf.huabo.hb1"]?.points?.length, 3);
    assert.equal(same.shows["xf.huabo.hb2"]?.points, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a failed page keeps that list and does not touch the other platforms", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "partners-fail-"));
  try {
    seed(dir, hemaPrev(), xifanPrev());
    const douyinBefore = readFileSync(path.join(dir, "douyin", "catalog.json"), "utf8");
    const hongguoBefore = readFileSync(path.join(dir, "hongguo", "status.json"), "utf8");
    const urls: string[] = [];
    const partial = await runPartners({ fetch: successFetch(urls, { browse2: "fail", modern2: "fail", details: false }), dest: dir, now: AT, details: false });
    assert.equal(partial.hema.browseComplete, false);
    assert.ok(partial.hema.errors.some((error) => error.includes("浏览")));
    assert.ok(partial.xifan.errors.some((error) => error.includes("现代")));
    const hema = JSON.parse(readFileSync(path.join(dir, "hema", "catalog.json"), "utf8")) as HemaCatalog;
    assert.equal(hema.books["41000000003"]?.title, "浏览新剧");
    assert.equal(hema.books["41000000999"]?.followCount, "9万");
    assert.deepEqual(hema.columns.map((column) => column.name), ["短剧推荐", "最新短剧"]);
    const xifan = JSON.parse(readFileSync(path.join(dir, "xifan", "catalog.json"), "utf8")) as XifanCatalog;
    assert.deepEqual(xifan.lists[0]?.ids, ["xf.huabo.hb1", "xf.huabo.old"]);
    assert.equal(xifan.shows["xf.jiuzhou.jz1"]?.title, "新入库");
    assert.equal(xifan.shows["xf.huabo.old"]?.title, "旧片");
    assert.equal(xifan.shows["xf.huabo.hb2"]?.bingeWatchNumber, 7);
    assert.equal(readFileSync(path.join(dir, "douyin", "catalog.json"), "utf8"), douyinBefore);
    assert.equal(readFileSync(path.join(dir, "hongguo", "status.json"), "utf8"), hongguoBefore);

    const wiped = mkdtempSync(path.join(tmpdir(), "partners-cat-"));
    try {
      seed(wiped, hemaPrev(), xifanPrev());
      const before = readFileSync(path.join(wiped, "xifan", "catalog.json"), "utf8");
      const blocked = await runPartners({ fetch: successFetch([], { category: "fail", details: false }), dest: wiped, now: AT, details: false });
      assert.ok(blocked.xifan.errors.some((error) => error.includes("题材")));
      assert.equal(readFileSync(path.join(wiped, "xifan", "catalog.json"), "utf8"), before);
      assert.equal(blocked.hema.ingested, 3);
      assert.equal(urls.some((url) => url.includes("kuaikaw.cn/drama/") || url.includes("getDuanjuInfo")), false);
    } finally {
      rmSync(wiped, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("request headers stay on the official hosts and carry no session tokens", () => {
  const headers = partnerHeaders("https://www.kuaikaw.cn/browse/0/2");
  assert.equal(headers.referer, "https://www.kuaikaw.cn/");
  assert.equal("cookie" in headers, false);
  assert.equal(JSON.stringify(headers).includes("X-Bogus"), false);
  assert.equal(JSON.stringify(headers).includes("msToken"), false);
  assert.equal(allowedPartnerUrl("https://www.kuaikaw.cn/drama/41000000001"), true);
  assert.equal(allowedPartnerUrl("https://xifan-api-cn.youlishipin.com/xifan/drama/getDuanjuInfo"), true);
  assert.equal(allowedPartnerUrl("https://dj.youlishipin.com/a.mp4"), false);
  assert.equal(allowedPartnerUrl("https://dj.youlishipin.com/duanju/video302?x=1"), false);
  assert.equal(allowedPartnerUrl("https://evil.example/a"), false);
});

test("the shell uses partners-update.lock and will not take the Hongguo or Douyin locks", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "partners-sh-"));
  const logDir = path.join(dir, "log");
  const hold = path.join(dir, "holding");
  const stop = path.join(dir, "stop");
  const fake = path.join(dir, "fake-node");
  spawnSync("mkfifo", [stop]);
  writeFileSync(fake, "#!/bin/bash\ntouch \"$PARTNERS_HOLD\"\nread -r < \"$PARTNERS_STOP\"\n");
  spawnSync("chmod", ["+x", fake, SCRIPT]);
  const env = {
    ...process.env,
    DUANJU_RADAR_ROOT: dir,
    PARTNERS_LOG_DIR: logDir,
    PARTNERS_NODE: fake,
    PARTNERS_HOLD: hold,
    PARTNERS_STOP: stop,
  };
  let first: ReturnType<typeof spawn> | undefined;
  try {
    const refused = spawnSync("bash", [SCRIPT], {
      env: { ...env, PARTNERS_LOCK_FILE: path.join(dir, "daily-update.lock") },
      encoding: "utf8",
    });
    assert.equal(refused.status, 1);
    assert.match(`${refused.stdout}${refused.stderr}`, /daily-update\.lock/);
    assert.equal(existsSync(path.join(dir, "daily-update.lock")), false);
    const douyin = spawnSync("bash", [SCRIPT], {
      env: { ...env, PARTNERS_LOCK_FILE: path.join(dir, "douyin-update.lock") },
      encoding: "utf8",
    });
    assert.equal(douyin.status, 1);
    assert.equal(existsSync(path.join(dir, "douyin-update.lock")), false);

    const lock = path.join(logDir, "partners-update.lock");
    first = spawn("bash", [SCRIPT], {
      env: { ...env, PARTNERS_LOCK_FILE: lock },
      detached: true,
      stdio: "ignore",
    });
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const watcher = watch(dir);
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        watcher.close();
        if (error) reject(error);
        else resolve();
      };
      watcher.on("change", () => { if (existsSync(hold)) finish(); });
      watcher.on("error", finish);
      first!.once("error", finish);
      first!.once("exit", (code) => finish(new Error(`holder exited ${code} before the lock was held`)));
      if (existsSync(hold)) finish();
    });
    const second = spawnSync("bash", [SCRIPT], {
      env: { ...env, PARTNERS_LOCK_FILE: lock },
      encoding: "utf8",
    });
    assert.equal(second.status, 0);
    assert.match(second.stdout, /another partners update is running/);
    const exited = new Promise((resolve) => first!.once("exit", resolve));
    writeFileSync(stop, "\n");
    await exited;
  } finally {
    if (first?.pid && first.exitCode == null) {
      try { process.kill(-first.pid, "SIGTERM"); } catch { first.kill("SIGTERM"); }
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
