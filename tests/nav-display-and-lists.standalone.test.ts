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
    ["/boards/lists/hot", "热播榜"],
    ["/boards/lists/real", "真人剧热播榜"],
    ["/boards/lists/ai", "AI剧热播榜"],
    ["/boards/lists/comic", "漫剧热播榜"],
    ["/boards/lists", "红果榜单"],
    ["/boards/actors", "演员榜"],
    ["/boards/movers", "飙升榜"],
    ["/boards/potential", "潜力新剧"],
    ["/boards/tags", "题材分布"],
    ["/boards/structure", "榜单结构"],
  ]);
  assert.equal(nav.includes("抖音最新榜"), false);
  assert.match(nav, /红果短剧榜/);
  assert.match(nav, /抖音短剧榜/);
  assert.match(nav, /河马短剧榜/);
  assert.match(nav, /西饭短剧榜/);
  assert.match(nav, /绿泡泡短剧榜/);
  assert.match(nav, /河马剧库/);
  assert.match(nav, /西饭剧库/);
  assert.match(nav, /绿泡泡短剧库/);
  assert.doesNotMatch(nav, /微信短剧榜/);
  assert.doesNotMatch(nav, /微信短剧库/);
});

test("content column display names change without changing routes, and 资讯总览 is the /all page name", () => {
  const nav = read("apps/web/app/components/shell/nav.ts");
  assert.match(nav, /title: "阅读与查数"/);
  assert.match(nav, /\{ to: "\/", label: "资讯"/);
  assert.match(nav, /\{ to: "\/boards\/journal", label: "日报"/);
  assert.match(nav, /label: "榜单"/);
  assert.match(nav, /sidebarLabel: "短剧榜单"/);
  assert.match(nav, /PLATFORM_BOARDS/);
  assert.match(nav, /\{ to: "\/boards\/library", label: "剧库"/);
  assert.match(nav, /\{ to: "\/boards\/downloads", label: "数据下载"/);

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
  const poster = read("modules/drama-boards/web/ui.tsx");
  assert.match(lists, /name: "红果榜单"/);
  assert.match(lists, /function OfficialBoardCard/);
  assert.match(poster, /className="dj-film-grid"/);
  assert.match(lists, /\/boards\/lists/);
  assert.match(lists, /\/boards\/dramas\/\$\{encodeURIComponent\(row\.id\)\}/);
  assert.match(lists, /placeholder="搜索剧名或题材"/);
  assert.match(lists, /全部题材/);
  assert.match(lists, /formatHeat\(row\.heat\)/);
  assert.match(lists, /row\.fav != null/);
  assert.match(lists, /row\.like/);
  assert.match(lists, /row\.days_on/);
  assert.doesNotMatch(lists, /className="dj-table"/);
  assert.doesNotMatch(lists, /dj-lead/);
  assert.match(poster, /暂无海报/);
});

test("去红果观看 and journal period tabs keep their original wording", () => {
  const drama = read("modules/drama-boards/web/drama.tsx");
  assert.match(drama, /去红果观看/);
  assert.match(drama, /去河马观看/);
  assert.match(drama, /去西饭观看/);
  const reader = read("modules/drama-boards/web/journal-reader.tsx");
  assert.match(reader, /day: "单剧细读"/);
  assert.match(reader, /week: "一周对读"/);
  assert.match(reader, /month: "月度长线观察"/);
});
