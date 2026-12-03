// Source-level checks for the 2026-11-23 SEO remediation. File-only (no database).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

test("robots allows public poster assets and still blocks the rest of boards-app", () => {
  const robots = read("site/public/robots.txt");
  const allow = robots.indexOf("Allow: /boards-app/assets/");
  const deny = robots.indexOf("Disallow: /boards-app/");
  assert.ok(allow >= 0 && deny >= 0 && allow < deny);
  assert.match(robots, /Disallow: \/admin\//);
  assert.match(robots, /Sitemap: \{\{siteUrl\}\}\/sitemap.xml/);
});

test("qualified items with a real body are not kept from Google just because a story exists", () => {
  const detail = read("packages/backend/src/publication/detail.ts");
  assert.match(detail, /googleNoindex: row\.indexable && row\.thin,/);
  assert.doesNotMatch(detail, /googleNoindex: row\.indexable && \(row\.thin \|\|/);
});

test("substantial topics are indexable with at least one selected item", () => {
  const topics = read("packages/backend/src/publication/topics.ts");
  assert.match(topics, /const isIndexable = \(total: number, _recent: number\) => total >= 1;/);
});

test("sitemaps drop the 302 journal hub and do not repeat report URLs in news.xml", () => {
  const server = read("modules/drama-boards/server.ts");
  assert.doesNotMatch(server, /loc: "\/boards\/journal"/);
  assert.match(server, /loc: `\/boards\/journal\/\$\{j\.slug\}`/);
  const sitemap = read("packages/backend/src/publication/sitemap.ts");
  assert.match(sitemap, /sectionOf\(e\) !== "reports"/);
  assert.match(sitemap, /r\.kind === "weekly"/);
  assert.match(sitemap, /r\.kind === "monthly"/);
});

test("topic H1 does not include the decorative monogram, and drama covers have a descriptive alt", () => {
  const topic = read("apps/web/app/routes/topic.tsx");
  assert.match(topic, /<h1 data-page-title=""/);
  const h1 = topic.slice(topic.indexOf("<h1 data-page-title=\"\""), topic.indexOf("</h1>", topic.indexOf("<h1 data-page-title=\"\"")));
  assert.doesNotMatch(h1, /BrandMark/);
  assert.match(h1, /\{topic\.name\}/);
  const drama = read("modules/drama-boards/web/drama.tsx");
  assert.match(drama, /alt=\{`\$\{data\.meta\.title\}的海报`\}/);
});

test("the homepage ItemList helper accepts real item URLs", () => {
  const home = read("apps/web/app/routes/home.tsx");
  assert.match(home, /path: `\/items\/\$\{c\.item\.id\}`/);
  const seo = read("apps/web/app/lib/seo.ts");
  assert.match(seo, /url: loc/);
});
