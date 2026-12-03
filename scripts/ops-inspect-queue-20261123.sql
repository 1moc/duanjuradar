SELECT name, state, priority, count(*) AS jobs
FROM pgboss.job
WHERE name LIKE 'content.%' OR name LIKE 'events.%'
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3;

SELECT s.tier, a.processing_state, count(*) AS articles
FROM articles a
JOIN sources s ON s.id = a.source_id
WHERE s.tier IN ('T1', 'T1_5')
GROUP BY 1, 2
ORDER BY 1, 2;

SELECT
  min(processing_retry_at) AT TIME ZONE 'Asia/Shanghai' AS min_retry_cst,
  count(*) FILTER (WHERE processing_retry_at IS NOT NULL) AS with_retry,
  count(*) FILTER (WHERE processing_state = 'new') AS still_new
FROM articles a
JOIN sources s ON s.id = a.source_id
WHERE s.tier IN ('T1', 'T1_5');
