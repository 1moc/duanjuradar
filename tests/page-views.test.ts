import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "@aihot/backend/config";
import { closeDb, sql } from "@aihot/backend/db";
import { stopBoss } from "@aihot/backend/jobs/queue";
import {
  isIgnoredPageView,
  loadPageViewStats,
  normalizeIpAddress,
  normalizePageViewPath,
  resolveClientIp,
  attachItemViews,
  itemPageViewPath,
  itemViewQueryCount,
  loadItemPageViews,
  recordPageView,
  resetItemPageViewCache,
  resetPageViewMemory,
} from "@aihot/backend/site/page-views";
import { buildApp } from "../apps/api/src/app.ts";

before(() => { resetPageViewMemory(); resetItemPageViewCache(); });
after(async () => {
  resetPageViewMemory();
  resetItemPageViewCache();
  await stopBoss();
  await closeDb();
});

test("only public page paths are counted, and query strings are dropped not stored", () => {
  assert.equal(normalizePageViewPath("/"), "/");
  assert.equal(normalizePageViewPath("/boards/dramas/abc?from=list"), "/boards/dramas/abc");
  assert.equal(normalizePageViewPath("/items/xyz#comments"), "/items/xyz");
  assert.equal(normalizePageViewPath("/api/site/meta"), null);
  assert.equal(normalizePageViewPath("/admin/stats"), null);
  assert.equal(normalizePageViewPath("/health"), null);
  assert.equal(normalizePageViewPath("/favicon.ico"), null);
  assert.equal(normalizePageViewPath("/boards-app/index.html"), null);
  assert.equal(normalizePageViewPath("../etc/passwd"), null);
});

test("health checks, crawlers and prefetch requests are ignored", () => {
  assert.equal(isIgnoredPageView({ userAgent: "Mozilla/5.0" }), false);
  assert.equal(isIgnoredPageView({ userAgent: "Googlebot/2.1" }), true);
  assert.equal(isIgnoredPageView({ userAgent: "curl/8.0" }), true);
  assert.equal(isIgnoredPageView({ userAgent: "Mozilla/5.0", headers: { purpose: "prefetch" } }), true);
});

test("recording increments PV once, then dedups, and never writes IP or query text", async () => {
  resetPageViewMemory();
  await sql`DELETE FROM page_view_days WHERE path = '/privacy'`;
  const first = await recordPageView({
    path: "/privacy?utm=secret&q=user-input",
    userAgent: "Mozilla/5.0 (compatible; TestBrowser/1.0)",
    ip: "203.0.113.9",
    cookieHeader: "",
  });
  assert.equal(first.recorded, true);
  assert.ok(first.setCookie);
  const second = await recordPageView({
    path: "/privacy",
    userAgent: "Mozilla/5.0 (compatible; TestBrowser/1.0)",
    ip: "203.0.113.9",
    cookieHeader: first.setCookie!.split(";")[0],
  });
  assert.equal(second.recorded, false);
  const rows = await sql<{ path: string; views: number }[]>`
    SELECT path, views FROM page_view_days WHERE path = '/privacy'
  `;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.path, "/privacy");
  assert.equal(rows[0]!.views, 1);
  const leaked = await sql<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM page_view_days
      WHERE path LIKE '%utm%' OR path LIKE '%203.0.113%' OR path LIKE '%user-input%'
    ) AS exists
  `;
  assert.equal(leaked[0]!.exists, false);
  const stats = await loadPageViewStats();
  assert.equal(stats.metric, "pv");
  assert.equal(stats.timezone, "Asia/Shanghai");
  assert.ok(stats.collectionStartedAt);
  assert.equal(stats.days.length, 30);
  assert.ok(stats.today.views >= 1);
});

test("the public beacon answers and the admin stats route stays behind existing auth", async () => {
  const app = await buildApp();
  try {
    const posted = await app.inject({
      method: "POST",
      url: "/api/site/page-view",
      headers: { "user-agent": "Mozilla/5.0", "content-type": "application/json" },
      payload: { path: "/about" },
    });
    assert.equal(posted.statusCode, 200);
    assert.equal(posted.json().ok, true);
    const unauth = await app.inject({ method: "GET", url: "/api/admin/page-views" });
    assert.equal(unauth.statusCode, 401);
  } finally {
    await app.close();
  }
});

test("the privacy page describes first-party PV, UV and hashed IP, and still stores no raw IP", () => {
  const text = readFileSync(path.join(REPO_ROOT, "site/pages/privacy.md"), "utf8");
  assert.match(text, /第一方访问统计/);
  assert.match(text, /独立访客（UV）/);
  assert.match(text, /dj_pv/);
  assert.match(text, /HMAC/);
  assert.match(text, /不保存或展示原始 IP|都不保存或展示原始 IP/);
  assert.match(text, /不是登录用户数/);
  assert.match(text, /不接入 Google Analytics/);
  assert.doesNotMatch(text, /默认不做自建访客统计/);
  assert.doesNotMatch(text, /这项统计用于站点运营，不是独立访客（UV）统计/);
});


test("article reading counts only the canonical detail path, from retained first-party PV", async () => {
  resetPageViewMemory();
  resetItemPageViewCache();
  const id = "pv-read-count-a";
  const path = itemPageViewPath(id);
  assert.equal(path, `/items/${id}`);
  assert.equal(itemPageViewPath(id + "/"), null);
  await sql`DELETE FROM page_view_days WHERE path LIKE ${"/items/" + id + "%"} OR path = '/all'`;

  const empty = await loadItemPageViews([id]);
  assert.equal(empty.ok, true);
  if (empty.ok) assert.equal(empty.counts.get(id), 0, "no rows is 0, not hidden or invented");

  await recordPageView({
    path: `/items/${id}?from=list`,
    userAgent: "Mozilla/5.0 (compatible; TestBrowser/1.0)",
    ip: "203.0.113.20",
    cookieHeader: "",
  });
  resetItemPageViewCache();
  const afterDetail = await loadItemPageViews([id]);
  assert.equal(afterDetail.ok, true);
  if (afterDetail.ok) assert.equal(afterDetail.counts.get(id), 1);

  // A list impression must not add to this article.
  await recordPageView({
    path: "/all",
    userAgent: "Mozilla/5.0 (compatible; TestBrowser/1.0)",
    ip: "203.0.113.21",
    cookieHeader: "",
  });
  resetItemPageViewCache();
  const afterList = await loadItemPageViews([id]);
  assert.equal(afterList.ok, true);
  if (afterList.ok) assert.equal(afterList.counts.get(id), 1);

  // Trailing slash on a stored row folds into the same total.
  await sql`
    INSERT INTO page_view_days (day, path, views)
    VALUES ((timezone('Asia/Shanghai', now()))::date, ${"/items/" + id + "/"}, 2)
    ON CONFLICT (day, path) DO UPDATE SET views = page_view_days.views + 2
  `;
  resetItemPageViewCache();
  const folded = await loadItemPageViews([id]);
  assert.equal(folded.ok, true);
  if (folded.ok) assert.equal(folded.counts.get(id), 3);

  // List and detail helpers share the same number.
  const attached = await attachItemViews([{ id }, { id: "pv-read-missing" }]);
  assert.equal(attached[0]!.views, 3);
  assert.equal(attached[1]!.views, 0);
  assert.equal(attached[0]!.views, (folded.ok ? folded.counts.get(id) : null));

  await sql`DELETE FROM page_view_days WHERE path LIKE ${"/items/" + id + "%"}`;
});

test("bots and the site SSR agent do not increment article reading counts", async () => {
  resetPageViewMemory();
  const id = "pv-read-count-bot";
  await sql`DELETE FROM page_view_days WHERE path = ${"/items/" + id}`;
  const bot = await recordPageView({
    path: `/items/${id}`,
    userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)",
  });
  const ssr = await recordPageView({
    path: `/items/${id}`,
    userAgent: "aihot-ssr",
  });
  assert.equal(bot.recorded, false);
  assert.equal(ssr.recorded, false);
  resetItemPageViewCache();
  const counts = await loadItemPageViews([id]);
  assert.equal(counts.ok, true);
  if (counts.ok) assert.equal(counts.counts.get(id), 0);
});

test("batch article view totals use one query and a short cache, not one query per card", async () => {
  resetItemPageViewCache();
  const ids = Array.from({ length: 40 }, (_, i) => `pv-batch-${i}`);
  await sql`DELETE FROM page_view_days WHERE path LIKE '/items/pv-batch-%'`;
  for (const [i, id] of ids.entries()) {
    await sql`
      INSERT INTO page_view_days (day, path, views)
      VALUES ((timezone('Asia/Shanghai', now()))::date, ${"/items/" + id}, ${i + 1})
    `;
  }
  const first = await loadItemPageViews(ids);
  assert.equal(first.ok, true);
  assert.equal(itemViewQueryCount, 1);
  if (first.ok) {
    assert.equal(first.counts.size, 40);
    assert.equal(first.counts.get("pv-batch-0"), 1);
    assert.equal(first.counts.get("pv-batch-39"), 40);
  }
  const again = await loadItemPageViews(ids);
  assert.equal(again.ok, true);
  assert.equal(itemViewQueryCount, 1, "the short cache must not pay a second query for the same ids");
  await sql`DELETE FROM page_view_days WHERE path LIKE '/items/pv-batch-%'`;
});

test("feed and item sources put 阅读 after AI 评分 and before 收藏, with theme tokens", () => {
  const feed = readFileSync(path.join(REPO_ROOT, "apps/web/app/features/feed/FeedItem.tsx"), "utf8");
  const item = readFileSync(path.join(REPO_ROOT, "apps/web/app/routes/item.tsx"), "utf8");
  const badge = readFileSync(path.join(REPO_ROOT, "apps/web/app/components/ui/ReadLabel.tsx"), "utf8");
  const scoreAt = feed.indexOf("<ScoreLabel");
  const readAt = feed.indexOf("<ReadLabel");
  const starAt = feed.indexOf("<StarButton");
  assert.ok(scoreAt >= 0 && readAt > scoreAt && starAt > readAt, "list order is AI 评分, 阅读, 收藏");
  assert.match(item, /<ScoreLabel[\s\S]{0,120}<ReadLabel/);
  assert.match(badge, /rounded-full/);
  assert.match(badge, /text-ui-caption-sm/);
  assert.match(badge, /text-ink-4/);
  assert.match(badge, /ring-line-soft/);
  assert.doesNotMatch(badge, /#[0-9a-fA-F]{3,8}/);
  assert.match(badge, /未知/);
  assert.doesNotMatch(badge, /终身|独立访客累计|UV/);
});


test("IPv4 and IPv6 addresses normalize, and client-supplied proxy headers cannot mint an IP from an untrusted peer", () => {
  assert.equal(normalizeIpAddress("::ffff:203.0.113.9"), "203.0.113.9");
  assert.equal(normalizeIpAddress("203.0.113.9:8080"), "203.0.113.9");
  assert.equal(normalizeIpAddress("2001:DB8::1"), "2001:db8::1");
  assert.equal(normalizeIpAddress("not-an-ip"), null);
  assert.equal(normalizeIpAddress(""), null);
  assert.equal(
    resolveClientIp({ remoteAddress: "203.0.113.9", headers: { "x-forwarded-for": "8.8.8.8, 1.2.3.4", "x-real-ip": "9.9.9.9" } }),
    "203.0.113.9",
    "an untrusted peer cannot spoof XFF or X-Real-IP",
  );
  assert.equal(
    resolveClientIp({ remoteAddress: "127.0.0.1", headers: { "x-forwarded-for": "8.8.8.8, 198.51.100.10" } }),
    "198.51.100.10",
    "a trusted hop uses the rightmost forwarded address, not the client-supplied leftmost one",
  );
  assert.equal(
    resolveClientIp({ remoteAddress: "127.0.0.1", headers: { "x-real-ip": "198.51.100.20", "x-forwarded-for": "1.1.1.1" } }),
    "198.51.100.20",
  );
  assert.equal(
    resolveClientIp({ remoteAddress: "127.0.0.1", headers: {} }),
    null,
    "missing client IP is not replaced by the proxy address",
  );
});

test("the same visitor can add PV after the short dedup window, while period UV and IP stay unique and are not daily sums", async () => {
  resetPageViewMemory();
  resetItemPageViewCache();
  await sql`DELETE FROM page_view_visitors`;
  await sql`DELETE FROM page_view_days WHERE path LIKE '/about-uv-%'`;
  await sql`DELETE FROM site_stats_meta WHERE key = 'visitor_metrics_started_at'`;

  const cookieA = "a".repeat(32);
  const first = await recordPageView({
    path: "/about",
    userAgent: "Mozilla/5.0 (compatible; TestBrowser/1.0)",
    remoteAddress: "203.0.113.30",
    cookieHeader: `dj_pv=${cookieA}`,
  });
  assert.equal(first.recorded, true);
  const againSoon = await recordPageView({
    path: "/about",
    userAgent: "Mozilla/5.0 (compatible; TestBrowser/1.0)",
    remoteAddress: "203.0.113.30",
    cookieHeader: `dj_pv=${cookieA}`,
  });
  assert.equal(againSoon.recorded, false, "short-term dedup still holds");

  const cookieB = "b".repeat(32);
  const secondVisitor = await recordPageView({
    path: "/changelog",
    userAgent: "Mozilla/5.0 (compatible; TestBrowser/1.0)",
    remoteAddress: "203.0.113.30",
    cookieHeader: `dj_pv=${cookieB}`,
  });
  assert.equal(secondVisitor.recorded, true);

  const started = await sql<{ value_at: Date }[]>`SELECT value_at FROM site_stats_meta WHERE key = 'visitor_metrics_started_at'`;
  assert.equal(started.length, 1, "visitor metrics start is recorded separately from older PV");

  const today = await loadPageViewStats();
  assert.equal(today.today.visitors, 2);
  assert.equal(today.today.ips, 1, "two visitors on the same IP add UV, not IP");
  assert.equal(today.last7Visitors.visitors, 2);
  assert.equal(today.last7Visitors.ips, 1);
  assert.ok(!JSON.stringify(today).includes("203.0.113.30"));
  assert.ok(!JSON.stringify(today).includes(process.env.PAGE_VIEW_HMAC_SECRET!));

  // Same visitor also appeared on previous days: period unique stays 2, not 2 + 1 + 1.
  const [hashRow] = await sql<{ visitor_hash: string; ip_hash: string | null }[]>`
    SELECT visitor_hash, ip_hash FROM page_view_visitors
    ORDER BY visitor_hash
    LIMIT 1
  `;
  assert.ok(hashRow?.visitor_hash.startsWith("v1:"));
  await sql`
    INSERT INTO page_view_visitors (day, visitor_hash, ip_hash)
    VALUES
      ((timezone('Asia/Shanghai', now()))::date - 2, ${hashRow!.visitor_hash}, ${hashRow!.ip_hash}),
      ((timezone('Asia/Shanghai', now()))::date - 3, ${hashRow!.visitor_hash}, ${hashRow!.ip_hash})
    ON CONFLICT DO NOTHING
  `;
  const week = await loadPageViewStats();
  assert.equal(week.last7Visitors.visitors, 2, "7-day UV is distinct visitors, not a sum of daily UV");
  assert.equal(week.last7Visitors.ips, 1);
  assert.equal(week.last30Visitors.visitors, 2);
  assert.equal(week.last7Visitors.complete, false);
  assert.ok(week.visitorMetricsStartedAt);

  const bot = await recordPageView({
    path: "/about",
    userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)",
    remoteAddress: "203.0.113.99",
    cookieHeader: `dj_pv=${"c".repeat(32)}`,
  });
  assert.equal(bot.recorded, false);
  const afterBot = await loadPageViewStats();
  assert.equal(afterBot.today.visitors, 2);
  assert.equal(afterBot.today.ips, 1);

  const noIp = await recordPageView({
    path: "/terms",
    userAgent: "Mozilla/5.0 (compatible; TestBrowser/1.0)",
    remoteAddress: "127.0.0.1",
    headers: {},
    cookieHeader: `dj_pv=${"d".repeat(32)}`,
  });
  assert.equal(noIp.recorded, true);
  const afterNoIp = await loadPageViewStats();
  assert.equal(afterNoIp.today.visitors, 3);
  assert.equal(afterNoIp.today.ips, 1, "a visit without a usable client IP still counts UV, not a proxy IP");

  await sql`DELETE FROM page_view_visitors`;
});
