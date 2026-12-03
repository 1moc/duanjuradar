SELECT s.id, s.kind, s.tier, s.participation_mode, s.site_fulltext, s.syndicate_fulltext, s.selection_class, s.tags
FROM sources s
WHERE s.id = 'external-manual-verified-20261123';

SELECT a.id, a.title, a.url, a.author,
       a.published_at AT TIME ZONE 'Asia/Shanghai' AS published_cst,
       a.discovered_at AT TIME ZONE 'Asia/Shanghai' AS discovered_cst,
       a.publication_time, a.backfill, a.backfill_reason, a.body_status,
       (a.body_text IS NOT NULL AND length(a.body_text) > 0) AS body_stored,
       a.processing_state,
       (a.backfill AND (a.published_at IS NULL OR a.discovered_at - a.published_at > interval '48 hours')) AS historical
FROM articles a
WHERE a.source_id = 'external-manual-verified-20261123'
ORDER BY a.published_at;

SELECT j.singleton_key, j.name, j.state, j.priority,
       j.start_after AT TIME ZONE 'Asia/Shanghai' AS start_after_cst
FROM pgboss.job j
WHERE j.singleton_key IN (
  SELECT id FROM articles WHERE source_id = 'external-manual-verified-20261123'
)
ORDER BY j.priority DESC, j.name;
