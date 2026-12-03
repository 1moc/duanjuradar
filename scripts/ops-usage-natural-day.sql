-- Read-only usage from real HTTP receipt_attempts (and related article counts).
-- Invoke with psql vars, Asia/Shanghai natural days as UTC bounds:
--   2026-11-23: -v start_ts='2026-11-22 16:00:00+00' -v end_ts='2026-11-23 16:00:00+00'
--   2026-11-24 full: -v start_ts='2026-11-23 16:00:00+00' -v end_ts='2026-11-24 16:00:00+00'
--   2026-11-24 so far: -v start_ts='2026-11-23 16:00:00+00' -v end_ts='2026-11-24 16:00:00+00'
--     (and filter end with LEAST(end, now()) in the queries below when :cut_now is 1)
-- Does not delete or rewrite receipts.
\pset pager off
\pset footer off

SELECT 'WINDOW' AS section, :'start_ts'::timestamptz AS start_ts, :'end_ts'::timestamptz AS end_ts,
       now() AT TIME ZONE 'UTC' AS utc_now, now() AT TIME ZONE 'Asia/Shanghai' AS bj_now,
       LEAST(:'end_ts'::timestamptz, now()) AS effective_end;

SELECT 'ATTEMPTS_BY_STATUS' AS section, ra.service, ra.origin, ra.status, ra.model,
       count(*) AS attempts,
       count(*) FILTER (WHERE ra.attempt = 1) AS first_attempts,
       count(*) FILTER (WHERE ra.attempt > 1) AS retry_attempts,
       count(DISTINCT ra.receipt_id) AS distinct_receipts,
       sum(ra.cost) FILTER (WHERE ra.cost IS NOT NULL) AS cost_sum_present,
       count(*) FILTER (WHERE ra.cost IS NOT NULL) AS cost_rows,
       string_agg(DISTINCT ra.currency, ',') AS currencies,
       string_agg(DISTINCT ra.cost_basis, ',') AS cost_bases
FROM receipt_attempts ra
WHERE ra.started_at >= :'start_ts'::timestamptz
  AND ra.started_at < LEAST(:'end_ts'::timestamptz, now())
GROUP BY ra.service, ra.origin, ra.status, ra.model
ORDER BY attempts DESC, ra.service;

SELECT 'ATTEMPTS_BY_PURPOSE' AS section, ra.service, ra.origin, r.purpose, ra.status,
       count(*) AS attempts,
       count(*) FILTER (WHERE ra.attempt = 1) AS first_attempts,
       count(*) FILTER (WHERE ra.attempt > 1) AS retry_attempts,
       count(*) FILTER (WHERE ra.status = 'received') AS received,
       count(*) FILTER (WHERE ra.status = 'failed') AS failed,
       count(*) FILTER (WHERE ra.status = 'unknown') AS unknown,
       count(*) FILTER (WHERE ra.status = 'pending') AS pending,
       count(DISTINCT ra.receipt_id) AS distinct_receipts,
       sum(ra.cost) FILTER (WHERE ra.cost IS NOT NULL) AS cost_sum_present,
       count(*) FILTER (WHERE ra.cost IS NOT NULL) AS cost_rows
FROM receipt_attempts ra
JOIN receipts r ON r.id = ra.receipt_id
WHERE ra.started_at >= :'start_ts'::timestamptz
  AND ra.started_at < LEAST(:'end_ts'::timestamptz, now())
GROUP BY ra.service, ra.origin, r.purpose, ra.status
ORDER BY attempts DESC, ra.service, r.purpose;

SELECT 'ATTEMPTS_TOTAL' AS section, ra.service, ra.origin,
       count(*) AS attempts,
       count(*) FILTER (WHERE ra.attempt = 1) AS first_attempts,
       count(*) FILTER (WHERE ra.attempt > 1) AS retry_attempts,
       count(*) FILTER (WHERE ra.status = 'received') AS received,
       count(*) FILTER (WHERE ra.status = 'failed') AS failed,
       count(*) FILTER (WHERE ra.status = 'unknown') AS unknown,
       count(*) FILTER (WHERE ra.status = 'pending') AS pending,
       count(DISTINCT ra.receipt_id) AS distinct_receipts,
       sum(ra.cost) FILTER (WHERE ra.cost IS NOT NULL) AS cost_sum_present,
       count(*) FILTER (WHERE ra.cost IS NOT NULL) AS cost_rows,
       string_agg(DISTINCT ra.cost_basis, ',') AS cost_bases
FROM receipt_attempts ra
WHERE ra.started_at >= :'start_ts'::timestamptz
  AND ra.started_at < LEAST(:'end_ts'::timestamptz, now())
GROUP BY ra.service, ra.origin
ORDER BY attempts DESC;

SELECT 'ARTICLES_NEW' AS section,
       count(*) AS new_articles,
       count(*) FILTER (WHERE backfill) AS backfill_flag,
       count(*) FILTER (WHERE NOT backfill) AS not_backfill
FROM articles
WHERE created_at >= :'start_ts'::timestamptz
  AND created_at < LEAST(:'end_ts'::timestamptz, now());

SELECT 'TOUCHED_ARTICLES' AS section,
       CASE
         WHEN art.discovered_at >= :'start_ts'::timestamptz
          AND art.discovered_at < LEAST(:'end_ts'::timestamptz, now()) THEN 'daily_new'
         WHEN art.discovered_at < :'start_ts'::timestamptz THEN 'backlog'
         ELSE 'other'
       END AS bucket,
       count(DISTINCT art.id) AS articles
FROM receipt_attempts ra
JOIN receipts r ON r.id = ra.receipt_id
JOIN articles art ON art.id = split_part(substr(r.subject, 9), '@', 1)
WHERE ra.started_at >= :'start_ts'::timestamptz
  AND ra.started_at < LEAST(:'end_ts'::timestamptz, now())
  AND r.subject LIKE 'article:%'
GROUP BY 2
ORDER BY 2;

SELECT 'ANALYSES' AS section, origin, relevance, count(*) AS n, count(DISTINCT article_id) AS articles
FROM analyses
WHERE created_at >= :'start_ts'::timestamptz
  AND created_at < LEAST(:'end_ts'::timestamptz, now())
GROUP BY origin, relevance
ORDER BY n DESC;

SELECT 'TOKENS' AS section, ra.service, ra.model, r.purpose, ra.origin,
       count(*) AS attempts,
       count(*) FILTER (WHERE
         (ra.usage->>'prompt_tokens') IS NOT NULL
         OR (ra.usage->>'input_tokens') IS NOT NULL
         OR (ra.usage->>'total_tokens') IS NOT NULL
       ) AS with_token_fields,
       sum(COALESCE((ra.usage->>'prompt_tokens')::numeric, (ra.usage->>'input_tokens')::numeric)) AS sum_input_tokens,
       sum(COALESCE((ra.usage->>'completion_tokens')::numeric, (ra.usage->>'output_tokens')::numeric)) AS sum_output_tokens,
       sum(COALESCE((ra.usage->>'total_tokens')::numeric, (ra.usage->>'totalTokens')::numeric)) AS sum_total_tokens,
       sum(ra.cost) FILTER (WHERE ra.cost IS NOT NULL) AS cost_sum_present,
       count(*) FILTER (WHERE ra.cost IS NOT NULL) AS cost_rows
FROM receipt_attempts ra
JOIN receipts r ON r.id = ra.receipt_id
WHERE ra.started_at >= :'start_ts'::timestamptz
  AND ra.started_at < LEAST(:'end_ts'::timestamptz, now())
GROUP BY ra.service, ra.model, r.purpose, ra.origin
ORDER BY attempts DESC;
