// Manual, limited visitor sample for local preview. Not a cron and not a production job.
// Writes gitignored catalogs under apps/web/public/boards-app/data/{hema,xifan}.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "@aihot/backend/config";
import { EDITION_PUBLIC_DIR } from "../edition-status.ts";
import {
  addHemaBrowse, applyHemaDetail, applyXifanDetail, catalogFromHemaHome, emptyXifanCatalog,
  xifanLeaves, xifanPublicId, xifanShowsFromPage, type HemaCatalog, type XifanCatalog,
} from "../backend/partners.ts";

const UA = "duanjuradar-preview/1.0 (+https://duanjuradar.com)";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getText(url: string, headers: Record<string, string> = {}) {
  const response = await fetch(url, { headers: { accept: "text/html,application/json", "user-agent": UA, ...headers } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return text;
}

function nextData(html: string): unknown {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match?.[1]) throw new Error("河马页面没有 __NEXT_DATA__");
  const payload = JSON.parse(match[1]) as { props?: { pageProps?: unknown } };
  return payload.props?.pageProps;
}

async function main() {
  const fetchedAt = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Shanghai" }).replace(" ", "T") + "+08:00";
  const hemaHeaders = { referer: "https://www.kuaikaw.cn/", origin: "https://www.kuaikaw.cn" };
  const home = nextData(await getText("https://www.kuaikaw.cn/", hemaHeaders));
  const hema = catalogFromHemaHome(home, fetchedAt);
  if (!hema) throw new Error("河马首页没有栏目");
  await sleep(400);
  const browse = nextData(await getText("https://www.kuaikaw.cn/browse", hemaHeaders));
  addHemaBrowse(hema, browse);
  const detailIds = [...new Set(hema.columns.flatMap((column) => column.bookIds.slice(0, 1)))].slice(0, 2);
  for (const bookId of detailIds) {
    await sleep(400);
    const page = nextData(await getText(`https://www.kuaikaw.cn/drama/${bookId}`, hemaHeaders));
    applyHemaDetail(hema, page);
  }
  writeCatalog("hema", hema);

  await sleep(400);
  const category = await xifan("portalPage", { reqType: "duanjuCategory" });
  const genres = xifanLeaves(category);
  if (!genres.length) throw new Error("西饭没有叶子题材");
  const xifanCatalog: XifanCatalog = emptyXifanCatalog(fetchedAt, genres);
  xifanCatalog.lists = genres.map((genre) => ({ name: genre.name, ids: [] }));
  for (let index = 0; index < genres.length; index += 1) {
    const genre = genres[index]!;
    await sleep(400);
    const page = await xifan("portalPage", {
      reqType: "aggregationPage",
      offset: "0",
      categoryId: String(genre.categoryId),
      categoryNames: genre.name,
      categoryVersion: String(genre.version),
    });
    const shows = xifanShowsFromPage(page);
    xifanCatalog.lists[index] = { name: genre.name, ids: shows.map((show) => xifanPublicId(show.source, show.duanjuId)) };
    for (const show of shows) xifanCatalog.shows[xifanPublicId(show.source, show.duanjuId)] = show;
  }
  const detailTargets = Object.values(xifanCatalog.shows).filter((show, index, all) => all.findIndex((item) => item.source === show.source) === index).slice(0, 2);
  for (const show of detailTargets) {
    await sleep(400);
    const detail = await xifan("getDuanjuInfo", { source: show.source, duanjuId: show.duanjuId });
    applyXifanDetail(xifanCatalog, detail);
  }
  xifanCatalog.officialSite = await probeXifanSite();
  writeCatalog("xifan", xifanCatalog);
  console.log(JSON.stringify({
    fetchedAt,
    hemaBooks: Object.keys(hema.books).length,
    hemaColumns: hema.columns.map((column) => [column.name, column.bookIds.length]),
    hemaDetails: detailIds,
    xifanGenres: genres.map((genre) => genre.name),
    xifanShows: Object.keys(xifanCatalog.shows).length,
    xifanDetails: detailTargets.map((show) => `${show.source}:${show.duanjuId}`),
    officialSite: xifanCatalog.officialSite,
  }, null, 2));
}

async function xifan(resource: string, params: Record<string, string>) {
  const query = new URLSearchParams({ ...params, version: "2001001", androidVersionCode: "28" });
  const text = await getText(`https://xifan-api-cn.youlishipin.com/xifan/drama/${resource}?${query}`);
  const payload = JSON.parse(text) as { ret?: number; result?: unknown };
  if (payload.ret !== 0 || !payload.result || typeof payload.result !== "object") throw new Error(`西饭 ${resource} 没有返回结果`);
  return payload.result;
}

async function probeXifanSite(): Promise<string | null> {
  try {
    const text = await getText("https://www.youlishipin.com/");
    if (text.includes("西饭") || text.toLowerCase().includes("youlishipin")) return "https://www.youlishipin.com/";
  } catch {
    return null;
  }
  return null;
}

function writeCatalog(name: string, catalog: HemaCatalog | XifanCatalog) {
  const dir = path.join(REPO_ROOT, EDITION_PUBLIC_DIR, "data", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "catalog.json"), JSON.stringify(catalog));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
