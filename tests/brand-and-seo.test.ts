import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "@aihot/backend/config";
import { pageMeta } from "../apps/web/app/lib/seo.ts";

test("the original 短剧雷达 SVG logo and raster icons are present and consistent", () => {
  const brand = path.join(REPO_ROOT, "site/brand");
  const svg = readFileSync(path.join(brand, "logo.svg"), "utf8");
  assert.match(svg, /aria-label="短剧雷达"/);
  assert.match(svg, /#e8b84a/);
  assert.match(svg, /#1c1410/);
  assert.doesNotMatch(svg, /DRAMA RADAR/i);
  assert.doesNotMatch(svg, /<rect x="118"/); // previous document-and-play mark
  const logo = readFileSync(path.join(REPO_ROOT, "site/brand/Logo.tsx"), "utf8");
  assert.match(logo, /function RadarMark/);
  assert.match(logo, /SITE\.name/);
  for (const file of ["logo.svg", "icon.png", "icon-192.png", "apple-icon.png", "favicon.ico"]) {
    assert.equal(existsSync(path.join(brand, file)), true, file);
  }
  const root = readFileSync(path.join(REPO_ROOT, "apps/web/app/root.tsx"), "utf8");
  assert.match(root, /\/logo\.svg/);
  assert.match(root, /\/favicon\.ico/);
  assert.match(root, /\/icon\.png/);
  assert.match(root, /\/apple-icon\.png/);
});

test("page metadata is unique, Chinese, and includes canonical, OG, Twitter and JSON-LD", () => {
  const pages = [
    { title: "短剧榜单", path: "/boards", description: "按综合、真人、AI、漫剧四个官方榜展示已发布的公开快照。" },
    { title: "演员榜 · 短剧榜单", path: "/boards/actors", description: "按当前上榜作品热度合计排列的演员榜。依据公开快照，不是实时排行。" },
    { title: "数据说明 · 短剧榜单", path: "/boards/about", description: "短剧榜单公开快照的数据日期、来源与使用限制。本栏目不是实时排行。" },
  ];
  const titles = new Set<string>();
  for (const page of pages) {
    const tags = pageMeta({ title: page.title, description: page.description, path: page.path, jsonLd: [{ "@type": "WebPage", name: page.title }] });
    const title = tags.find((t) => "title" in t && !("property" in t) && !("name" in t)) as { title: string };
    assert.ok(title.title.includes("短剧雷达") || title.title.includes("短剧榜单") || title.title.includes("演员"));
    assert.equal(titles.has(title.title), false, title.title);
    titles.add(title.title);
    assert.ok(tags.some((t) => "name" in t && t.name === "description" && String((t as { content: string }).content).length > 10));
    assert.ok(tags.some((t) => "tagName" in t && (t as { rel?: string }).rel === "canonical"));
    assert.ok(tags.some((t) => "property" in t && t.property === "og:title"));
    assert.ok(tags.some((t) => "name" in t && t.name === "twitter:card"));
    const json = tags.find((t) => t && typeof t === "object" && "script:ld+json" in t);
    assert.ok(json, `json-ld missing for ${page.path}`);
    const desc = tags.find((t) => "name" in t && t.name === "description") as { content: string };
    assert.doesNotMatch(desc.content, /实时排行榜|搜索排名|保证收录/);
  }
});

test("admin login is marked noindex in the route module", () => {
  const login = readFileSync(path.join(REPO_ROOT, "apps/web/app/routes/admin-login.tsx"), "utf8");
  assert.match(login, /noindex/);
  const layout = readFileSync(path.join(REPO_ROOT, "apps/web/app/routes/admin/layout.tsx"), "utf8");
  assert.match(layout, /noindex, nofollow/);
  assert.match(layout, /X-Robots-Tag/);
});

test("robots.txt keeps the sitemap and does not advertise the admin", () => {
  const robots = readFileSync(path.join(REPO_ROOT, "site/public/robots.txt"), "utf8");
  assert.match(robots, /Sitemap: \{\{siteUrl\}\}\/sitemap.xml/);
  assert.match(robots, /Disallow: \/admin\//);
  assert.match(robots, /Allow: \/boards-app\/assets\//);
  assert.match(robots, /Disallow: \/boards-app\//);
});
