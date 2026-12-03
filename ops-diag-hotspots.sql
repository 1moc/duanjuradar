\pset pager off
SET timezone = 'Asia/Shanghai';

\echo ===== SOURCES =====
SELECT id, name, kind, tier, coalesce(selection_class,'(none)') AS class,
       participation_mode, enabled, health, fail_count,
       last_fetch_at, last_ok_at,
       left(coalesce(last_error,''), 160) AS last_error,
       next_fetch_at
FROM sources
ORDER BY id;

\echo ===== ARTICLE COUNTS BY SOURCE =====
SELECT s.id, s.name,
       count(a.id) AS articles,
       count(a.id) FILTER (WHERE a.discovered_at >= now() - interval '48 hours') AS last_48h,
       count(a.id) FILTER (WHERE a.body_status = 'ok') AS body_ok,
       count(a.id) FILTER (WHERE a.body_status = 'pending') AS body_pending,
       count(a.id) FILTER (WHERE a.body_status = 'none') AS body_none,
       min(a.discovered_at) AS first_seen,
       max(a.discovered_at) AS last_seen
FROM sources s
LEFT JOIN articles a ON a.source_id = s.id
GROUP BY s.id, s.name
ORDER BY articles DESC;

\echo ===== PUBLICATIONS =====
SELECT count(*) AS pubs,
       count(*) FILTER (WHERE visibility='public') AS public,
       count(*) FILTER (WHERE eligible) AS eligible,
       count(*) FILTER (WHERE selected) AS selected,
       count(*) FILTER (WHERE visibility='public' AND eligible) AS pool,
       count(*) FILTER (WHERE visibility='public' AND selected) AS featured,
       count(*) FILTER (WHERE score IS NOT NULL) AS scored,
       round(avg(score)::numeric,2) AS avg_score,
       min(score) AS min_score,
       max(score) AS max_score
FROM publications;

\echo ===== PUBLICATIONS BY SOURCE =====
SELECT p.source_id, s.name,
       count(*) AS pubs,
       count(*) FILTER (WHERE p.eligible) AS eligible,
       count(*) FILTER (WHERE p.selected) AS selected,
       count(*) FILTER (WHERE p.score IS NOT NULL) AS scored,
       round(avg(p.score)::numeric,2) AS avg_score
FROM publications p
JOIN sources s ON s.id=p.source_id
GROUP BY p.source_id, s.name
ORDER BY pubs DESC;

\echo ===== ANALYSES LATEST RELEVANCE =====
WITH latest AS (
  SELECT DISTINCT ON (article_id) article_id, relevance, score, selected, model, prompt_version, created_at, output
  FROM analyses
  ORDER BY article_id, id DESC
)
SELECT relevance, count(*) ,
       count(*) FILTER (WHERE score IS NOT NULL) AS scored,
       count(*) FILTER (WHERE selected) AS selected_flag,
       round(avg(score)::numeric,2) AS avg_score
FROM latest
GROUP BY relevance
ORDER BY 1;

\echo ===== ARTICLES WITHOUT ANALYSIS =====
SELECT count(*) FILTER (WHERE an.id IS NULL) AS no_analysis,
       count(*) FILTER (WHERE an.id IS NOT NULL AND an.relevance IS NULL) AS analysis_no_relevance,
       count(*) AS articles
FROM articles a
LEFT JOIN LATERAL (
  SELECT id, relevance FROM analyses WHERE article_id=a.id AND input_revision=a.revision ORDER BY id DESC LIMIT 1
) an ON true;

\echo ===== BLOCK REASONS (from latest analysis output) =====
WITH latest AS (
  SELECT DISTINCT ON (article_id) article_id, relevance, output
  FROM analyses
  ORDER BY article_id, id DESC
)
SELECT relevance,
       coalesce(output->>'reason', output->>'block_reason', output->>'why', output#>>'{prefilter,reason}', '(no reason field)') AS reason,
       count(*)
FROM latest
GROUP BY 1,2
ORDER BY 3 DESC
LIMIT 40;

\echo ===== BUDGETS =====
SELECT service, per_minute, per_hour, per_day, left(coalesce(note,''),80) AS note FROM budgets ORDER BY service;

\echo ===== RECEIPT ATTEMPTS LAST 48H =====
SELECT service, status, count(*) AS n,
       count(*) FILTER (WHERE started_at >= date_trunc('day', now())) AS today,
       coalesce(sum(cost),0) AS cost_sum,
       max(started_at) AS last_at
FROM receipt_attempts
WHERE started_at >= now() - interval '7 days'
GROUP BY service, status
ORDER BY service, status;

\echo ===== RECEIPTS TODAY BY PURPOSE =====
SELECT service, purpose, status, count(*) , coalesce(sum(cost),0) AS cost_sum
FROM receipts
WHERE created_at >= date_trunc('day', now())
GROUP BY 1,2,3
ORDER BY 4 DESC;

\echo ===== RECEIPTS LAST 7D BY PURPOSE =====
SELECT date_trunc('day', created_at) AS day, service, purpose, status, count(*)
FROM receipts
WHERE created_at >= now() - interval '7 days'
GROUP BY 1,2,3,4
ORDER BY 1 DESC, 5 DESC;

\echo ===== FETCH RUNS LAST 20 =====
SELECT r.source_id, r.status, r.found_count, r.new_count,
       r.started_at, r.finished_at,
       left(coalesce(r.error,''),160) AS error
FROM fetch_runs r
ORDER BY r.started_at DESC
LIMIT 20;

\echo ===== FETCH RUNS SUMMARY =====
SELECT source_id, status, count(*), sum(found_count) AS found, sum(new_count) AS new,
       max(started_at) AS last_start
FROM fetch_runs
GROUP BY 1,2
ORDER BY 1,2;

\echo ===== JOB RUNS LAST 15 =====
SELECT job, status, started_at, finished_at, left(coalesce(error,''),160) AS error
FROM job_runs
ORDER BY started_at DESC
LIMIT 15;

\echo ===== PGBOSS JOB STATES =====
SELECT name, state, count(*)
FROM pgboss.job
GROUP BY 1,2
ORDER BY 1,2;

\echo ===== SAMPLE LATEST ARTICLES (title/time/source only) =====
SELECT a.source_id, a.title, a.published_at, a.discovered_at, a.body_status,
       an.relevance, an.score, p.eligible, p.selected, p.visibility
FROM articles a
LEFT JOIN LATERAL (
  SELECT relevance, score FROM analyses WHERE article_id=a.id ORDER BY id DESC LIMIT 1
) an ON true
LEFT JOIN publications p ON p.article_id=a.id
ORDER BY a.discovered_at DESC
LIMIT 25;

\echo ===== SCORED BUT NOT SELECTED =====
SELECT p.source_id, p.title, p.score, p.eligible, p.selected, p.category, p.published_at
FROM publications p
WHERE p.score IS NOT NULL
ORDER BY p.score DESC
LIMIT 25;
