-- After deploying the live-before-historical-official queue rule, retune already-queued
-- extract/analyse jobs so historical official backlog no longer sits at priority 1.
-- Does not change start times, retry holds (including the 11:41 CST official window),
-- selection thresholds, or historical-event rules. Reversible.

CREATE TABLE IF NOT EXISTS ops_historical_priority_backup_20261123 AS
SELECT j.id, j.name, j.priority, j.state, j.singleton_key, now() AS backed_up_at
FROM pgboss.job j
JOIN articles a ON a.id = j.singleton_key
JOIN sources s ON s.id = a.source_id
WHERE j.name IN ('content.analyze', 'content.extract')
  AND j.state IN ('created', 'retry');

UPDATE pgboss.job j
SET priority = -1
FROM articles a
JOIN sources s ON s.id = a.source_id
WHERE j.singleton_key = a.id
  AND j.name IN ('content.analyze', 'content.extract')
  AND j.state IN ('created', 'retry')
  AND s.tier IN ('T1', 'T1_5')
  AND a.backfill
  AND (a.published_at IS NULL OR a.discovered_at - a.published_at > interval '48 hours')
  AND j.priority <> -1;

UPDATE pgboss.job j
SET priority = 0
FROM articles a
JOIN sources s ON s.id = a.source_id
WHERE j.singleton_key = a.id
  AND j.name IN ('content.analyze', 'content.extract')
  AND j.state IN ('created', 'retry')
  AND NOT (
    a.backfill AND (a.published_at IS NULL OR a.discovered_at - a.published_at > interval '48 hours')
  )
  AND s.tier NOT IN ('T1', 'T1_5')
  AND j.priority <> 0;

SELECT j.priority, s.tier, count(*) AS jobs
FROM pgboss.job j
JOIN articles a ON a.id = j.singleton_key
JOIN sources s ON s.id = a.source_id
WHERE j.name IN ('content.analyze', 'content.extract')
  AND j.state IN ('created', 'retry')
GROUP BY j.priority, s.tier
ORDER BY j.priority DESC, s.tier;
