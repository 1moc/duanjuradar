-- Inspect and clear only budget-window deferrals (processing_error like Budget for * exhausted).
-- Does not re-run already analyzed articles or failed/unknown-receipt rows.

SELECT processing_state, processing_error, processing_retry_at, count(*) AS n
FROM articles
WHERE processing_retry_at IS NOT NULL
GROUP BY 1, 2, 3
ORDER BY n DESC, processing_retry_at;

SELECT a.processing_state, s.tier, s.class, s.participation_mode,
       (a.body_text IS NOT NULL OR a.excerpt IS NOT NULL) AS has_text,
       a.body_status,
       count(*) AS n
FROM articles a
JOIN sources s ON s.id = a.source_id
WHERE a.processing_state = 'new'
  AND a.processing_retry_at IS NOT NULL
  AND a.processing_error LIKE 'Budget for % exhausted (%'
GROUP BY 1, 2, 3, 4, 5, 6
ORDER BY n DESC;

UPDATE articles
SET processing_retry_at = NULL
WHERE processing_state = 'new'
  AND processing_retry_at IS NOT NULL
  AND processing_error LIKE 'Budget for % exhausted (%';
