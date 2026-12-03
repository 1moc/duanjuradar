// One-time manual ingest of three verified public short-drama industry articles (2026-11-23).
// This is not an auto-collect source: collect() skips kind=external. Full text is not stored
// because 每经网 and 河南日报网 forbid reprint/excerpt/mirroring without written authorization,
// and 京报网 gives no license to host the article body on this site. Public display stays
// summary-plus-original-link (site_fulltext and syndicate_fulltext remain false).
//
// Usage (do not print secrets):
//   node --env-file-if-exists=.env scripts/ops-ingest-verified-industry-20261123.ts
// Production: copy this script with the release, then run it inside an already-running
// app container (web or api, not a second worker). Idempotent: existing rows are left in place.
import { isHistorical } from "@aihot/backend/content/materials";
import { upsertMaterial } from "@aihot/backend/content/materials";
import { closeDb, sql } from "@aihot/backend/db";
import { processingPriority, queueProcessing } from "@aihot/backend/jobs/content";

const SOURCE_ID = "external-manual-verified-20261123";
const SOURCE_NAME = "人工补录（2026-11-23核实行业稿）";

const ITEMS = [
  {
    url: "https://news.bjd.com.cn/2026/11/22/12039323.shtml",
    title: "整改、下架！红果短剧最新公告",
    author: "京报网",
    publishedAt: new Date("2026-11-22T08:33:02+08:00"),
    publicationTime: "2026-11-22T08:33:02+08:00",
    outlet: "京报网",
  },
  {
    url: "https://www.nbd.com.cn/articles/2026-11-22/4655166.html",
    title: "红果短剧发布治理公告：拦截下架12323部AI剧、91部真人剧",
    author: "每经AI快讯",
    publishedAt: new Date("2026-11-22T19:45:48+08:00"),
    publicationTime: "2026-11-22T19:45:48+08:00",
    outlet: "每经网",
  },
  {
    url: "https://www.henandaily.cn/news/2026/1123/1269003.html",
    title: "发展微短剧需要“加减”并用",
    author: "河南日报",
    publishedAt: new Date("2026-11-23T00:00:00+08:00"),
    publicationTime: "2026-11-23",
    outlet: "河南日报网",
  },
] as const;

const [existing] = await sql<{ id: string }[]>`SELECT id FROM sources WHERE id = ${SOURCE_ID}`;
if (!existing) {
  await sql`
    INSERT INTO sources (id, name, kind, config, tier, selection_class, participation_mode, interval_minutes, tags, site_fulltext, syndicate_fulltext, enabled, health, next_fetch_at)
    VALUES (${SOURCE_ID}, ${SOURCE_NAME}, 'external', '{}'::jsonb, 'T2', 'general_media', 'editorial', 1440,
            ${["manual-backfill", "not-auto-collect"]}, false, false, true, 'ok', '2100-01-01')`;
} else {
  await sql`
    UPDATE sources
    SET name = ${SOURCE_NAME},
        kind = 'external',
        tier = 'T2',
        selection_class = coalesce(selection_class, 'general_media'),
        participation_mode = 'editorial',
        tags = ${["manual-backfill", "not-auto-collect"]},
        site_fulltext = false,
        syndicate_fulltext = false,
        enabled = true,
        next_fetch_at = '2100-01-01'
    WHERE id = ${SOURCE_ID}`;
}

const results: Array<Record<string, unknown>> = [];
let created = 0;
for (const item of ITEMS) {
  const res = await upsertMaterial({
    sourceId: SOURCE_ID,
    url: item.url,
    title: item.title,
    author: item.author,
    publishedAt: item.publishedAt,
    publicationTime: item.publicationTime,
    bodyStatus: "none",
    via: "ingest",
    backfill: "first-import",
    raw: {
      outlet: item.outlet,
      _aihot: { manualIngestBatch: "verified-industry-20261123", fulltextStored: false },
    },
  });
  if (res.created) created += 1;
  const [row] = await sql<{
    id: string; title: string; url: string; author: string | null; published_at: Date;
    discovered_at: Date; backfill: boolean; backfill_reason: string | null; body_status: string;
    body_text: string | null; processing_state: string | null;
  }[]>`
    SELECT id, title, url, author, published_at, discovered_at, backfill, backfill_reason, body_status, body_text, processing_state
    FROM articles WHERE id = ${res.articleId}`;
  const historical = isHistorical(row!);
  const priority = processingPriority({ historical, tier: "T2" });
  if (res.created || res.revised || res.processingNeeded) {
    await queueProcessing(res.articleId, { step: "analyze" });
  }
  results.push({
    articleId: row!.id,
    created: res.created,
    title: row!.title,
    url: row!.url,
    author: row!.author,
    published_at: row!.published_at.toISOString(),
    backfill: row!.backfill,
    backfill_reason: row!.backfill_reason,
    historical,
    analyze_priority: priority,
    body_status: row!.body_status,
    body_stored: row!.body_text != null && row!.body_text.length > 0,
  });
}

await sql`UPDATE sources SET last_fetch_at = now(), last_ok_at = now() WHERE id = ${SOURCE_ID}`;
await sql`INSERT INTO ingest_events (client, kind, status, summary)
          VALUES ('ops-manual-20261123', 'items', 'ok', ${sql.json({ sourceId: SOURCE_ID, received: ITEMS.length, created })})`;

console.log(JSON.stringify({ sourceId: SOURCE_ID, received: ITEMS.length, created, items: results }, null, 2));
await closeDb();
