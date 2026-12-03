// Display-name and official-list card regressions: routes, filters, and period-tab wording stay put.
// File-only (no app/db imports) so it can run without the test database copy step.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

test("board column display names change without changing routes", () => {
  const nav = read("modules/drama-boards/nav.ts");
  const items = [...nav.matchAll(/\{\s*to: "([^"]+)",\s*label: "([^"]+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(items, [
    ["/boards", "榜单总览"],
    ["/boards/lists", "红果榜单"],
    ["/boards/actors", "演员榜"],
    ["/boards/movers", "飙升榜"],
    ["/boards/potential", "潜力新剧"],
    ["/boards/tags", "题材分布"],
    ["/boards/structure", "榜单结构"],
    ["/boards/library", "短剧库"],
    ["/boards/journal", "短剧日报"],
    ["/boards/downloads", "数据下载"],
  ]);
});

test("content column display names change without changing routes, and 资讯总览 is the /all page name", () => {
  const nav = read("apps/web/app/components/shell/nav.ts");
  assert.match(nav, /title: "内容资讯"/);
  assert.match(nav, /\{ to: "\/", label: "资讯精选"/);
  assert.match(nav, /\{ to: "\/all", label: "资讯总览"/);
  assert.match(nav, /\{ to: "\/daily", label: "资讯日报"/);
  assert.match(nav, /\{ to: "\/topics", label: "资讯分类"/);
  assert.match(nav, /\{ to: "\/starred", label: "我的收藏"/);
  assert.match(nav, /\{ key: "all", to: "\/all", label: "资讯总览"/);
  assert.match(nav, /\{ key: "featured", to: "\/", label: "资讯精选"/);
  assert.match(nav, /\{ key: "daily", to: "\/daily", label: "资讯日报"/);

  const allPage = read("apps/web/app/routes/all.tsx");
  assert.match(allPage, /name: "资讯总览"/);
  assert.match(allPage, /const ALL_TITLE = "资讯总览"/);
  assert.match(allPage, /listPath\("\/all"/);
  assert.doesNotMatch(allPage, /全部短剧动态/);
  const site = read("site/site.ts");
  assert.match(site, /all: "资讯总览"/);
});

test("红果榜单 lists use a poster-card grid instead of the ranking table, and keep existing routes", () => {
  const lists = read("modules/drama-boards/web/lists.tsx");
  assert.match(lists, /name: "红果榜单"/);
  assert.match(lists, /function OfficialBoardCard/);
  assert.match(lists, /className="dj-film-grid"/);
  assert.match(lists, /\/boards\/lists/);
  assert.match(lists, /\/boards\/dramas\/\$\{encodeURIComponent\(row\.id\)\}/);
  assert.match(lists, /placeholder="搜索剧名或题材"/);
  assert.match(lists, /全部题材/);
  assert.match(lists, /if \(row\.heat != null\)/);
  assert.match(lists, /if \(row\.fav != null\)/);
  assert.match(lists, /if \(row\.like != null\)/);
  assert.match(lists, /if \(row\.days_on != null\)/);
  assert.doesNotMatch(lists, /className="dj-table"/);
  assert.doesNotMatch(lists, /dj-lead/);
  const poster = read("modules/drama-boards/web/ui.tsx");
  assert.match(poster, /暂无海报/);
});

test("去红果观看 and journal period tabs keep their original wording", () => {
  const drama = read("modules/drama-boards/web/drama.tsx");
  assert.match(drama, /去红果观看/);
  const reader = read("modules/drama-boards/web/journal-reader.tsx");
  assert.match(reader, /day: "日报"/);
  assert.match(reader, /week: "周报"/);
  assert.match(reader, /month: "月报"/);
});
