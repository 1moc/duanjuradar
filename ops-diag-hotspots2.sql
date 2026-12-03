\pset pager off
SET timezone = 'Asia/Shanghai';

\echo ===== UNANALYZED BY SOURCE =====
SELECT s.id, count(*) AS unanalyzed
FROM articles a
JOIN sources s ON s.id=a.source_id
WHERE NOT EXISTS (
  SELECT 1 FROM analyses an WHERE an.article_id=a.id AND an.input_revision=a.revision AND an.relevance IS NOT NULL
)
GROUP BY s.id
ORDER BY unanalyzed DESC;

\echo ===== OFFICIAL SOURCE TITLES AND STATUS =====
SELECT a.source_id, a.title, a.published_at, a.body_status,
       an.relevance, an.score, left(coalesce(an.output->>'reason',''),120) AS reason
FROM articles a
LEFT JOIN LATERAL (
  SELECT relevance, score, output FROM analyses WHERE article_id=a.id ORDER BY id DESC LIMIT 1
) an ON true
WHERE a.source_id IN ('web-nrta-policy','web-nrta-news','web-cac-notices')
ORDER BY a.source_id, a.published_at DESC NULLS LAST;

\echo ===== UNKNOWN ANALYSES =====
SELECT a.source_id, a.title, an.model, an.prompt_version,
       left(coalesce(an.output::text,''),240) AS output_head
FROM analyses an
JOIN articles a ON a.id=an.article_id
WHERE an.id IN (
  SELECT DISTINCT ON (article_id) id FROM analyses ORDER BY article_id, id DESC
)
AND an.relevance='unknown'
ORDER BY an.created_at;

\echo ===== RECEIPT ERRORS / MODELS =====
SELECT service, model, purpose, status, count(*),
       max(left(coalesce(error,''),160)) AS sample_error,
       min(cost) AS min_cost, max(cost) AS max_cost,
       count(*) FILTER (WHERE usage IS NOT NULL) AS with_usage
FROM receipts
GROUP BY 1,2,3,4
ORDER BY 5 DESC;

\echo ===== USAGE SAMPLE (no request/response bodies) =====
SELECT purpose, model, status, usage, cost, cost_basis, created_at
FROM receipts
WHERE usage IS NOT NULL
ORDER BY created_at DESC
LIMIT 8;

\echo ===== COMPOSE FAILURES =====
SELECT started_at, status, left(coalesce(error,''),200) AS error, left(coalesce(detail::text,''),200) AS detail
FROM job_runs
WHERE job LIKE '%compose%'
ORDER BY started_at DESC
LIMIT 8;
