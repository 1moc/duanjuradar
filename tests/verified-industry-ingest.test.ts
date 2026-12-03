// One-time manual ingest of verified public industry URLs: first-import is kept, but
// items published within 48 hours are not historical, get live T2 priority, and do not
// fetch full text when the outlet license forbids on-site reproduction.
import { tag } from "./setup.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { isHistorical } from "@aihot/backend/content/materials";
import { upsertMaterial } from "@aihot/backend/content/materials";
import { closeDb, sql } from "@aihot/backend/db";
import { processingPriority, queueProcessing } from "@aihot/backend/jobs/content";
import { stopBoss } from "@aihot/backend/jobs/queue";

const T = tag();
const MANUAL = `test-manual-verified-${T}`;
const OFFICIAL = `test-official-history-${T}`;

after(async () => {
  await stopBoss();
  await closeDb();
});

before(async () => {
  await sql`
    INSERT INTO sources (id, name, kind, config, tier, selection_class, participation_mode, interval_minutes, tags, site_fulltext, syndicate_fulltext, enabled, next_fetch_at)
    VALUES
      (${MANUAL}, '人工补录（测试）', 'external', '{}'::jsonb, 'T2', 'general_media', 'editorial', 1440, ${["manual-backfill"]}, false, false, true, '2100-01-01'),
      (${OFFICIAL}, '官方积压（测试）', 'web_list', '{}'::jsonb, 'T1', null, 'editorial', 180, ${["官方"]}, false, false, true, '2100-01-01')`;
});

test("a first-import industry URL from the last 24 hours is not historical and outranks official history", async () => {
  const discovered = new Date("2026-11-23T11:26:00+08:00");
  const published = new Date("2026-11-22T19:45:48+08:00");
  const { articleId, created, backfill } = await upsertMaterial({
    sourceId: MANUAL,
    url: `https://www.nbd.com.cn/articles/2026-11-22/example-${T}.html`,
    title: "红果短剧发布治理公告：拦截下架12323部AI剧、91部真人剧",
    author: "每经AI快讯",
    publishedAt: published,
    publicationTime: "2026-11-22T19:45:48+08:00",
    bodyStatus: "none",
    via: "ingest",
    backfill: "first-import",
    discoveredAt: discovered,
  });
  assert.equal(created, true);
  assert.equal(backfill, true);
  const [row] = await sql<{
    backfill: boolean; backfill_reason: string | null; body_status: string; body_text: string | null;
    published_at: Date; discovered_at: Date; publication_time: string | null; site_fulltext: boolean; syndicate_fulltext: boolean;
  }[]>`
    SELECT a.backfill, a.backfill_reason, a.body_status, a.body_text, a.published_at, a.discovered_at, a.publication_time,
           s.site_fulltext, s.syndicate_fulltext
    FROM articles a JOIN sources s ON s.id = a.source_id WHERE a.id = ${articleId}`;
  assert.equal(row!.backfill_reason, "first-import");
  assert.equal(row!.body_status, "none");
  assert.equal(row!.body_text, null);
  assert.equal(row!.site_fulltext, false);
  assert.equal(row!.syndicate_fulltext, false);
  assert.equal(row!.publication_time, "2026-11-22T19:45:48+08:00");
  assert.equal(isHistorical(row!), false);
  assert.equal(processingPriority({ historical: isHistorical(row!), tier: "T2" }), 0);

  const oldPublished = new Date("2026-05-23T10:00:00+08:00");
  const { articleId: officialId } = await upsertMaterial({
    sourceId: OFFICIAL,
    url: `https://www.nrta.gov.cn/art/2026/5/23/example-${T}.html`,
    title: "半年前的官方通稿",
    publishedAt: oldPublished,
    bodyStatus: "ok",
    bodyText: "历史正文。",
    via: "fetch",
    backfill: "first-import",
    discoveredAt: discovered,
  });
  const [official] = await sql<{ backfill: boolean; published_at: Date; discovered_at: Date }[]>`
    SELECT backfill, published_at, discovered_at FROM articles WHERE id = ${officialId}`;
  assert.equal(isHistorical(official!), true);
  assert.equal(processingPriority({ historical: true, tier: "T1" }), -1);

  await queueProcessing(articleId, { step: "analyze" });
  await queueProcessing(officialId, { step: "analyze" });
  const jobs = await sql<{ singleton_key: string; name: string; priority: number }[]>`
    SELECT singleton_key, name, priority FROM pgboss.job
    WHERE singleton_key IN (${articleId}, ${officialId})
    ORDER BY priority DESC, singleton_key`;
  const byId = Object.fromEntries(jobs.map((j) => [j.singleton_key, j]));
  assert.equal(byId[articleId]?.name, "content.analyze");
  assert.equal(byId[officialId]?.name, "content.analyze");
  assert.equal(byId[articleId]?.priority, 0);
  assert.equal(byId[officialId]?.priority, -1);
  assert.ok((byId[articleId]?.priority ?? -99) > (byId[officialId]?.priority ?? 99));
  assert.equal(jobs.some((j) => j.name === "content.extract"), false);
});
