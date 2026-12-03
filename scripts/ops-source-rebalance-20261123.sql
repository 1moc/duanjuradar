-- Rebalance collection intervals on this site only.
-- Does not delete articles, analyses, or sources; does not change enabled flags, secrets, or budgets.
-- Rollback: scripts/ops-source-rebalance-20261123.rollback.sql

BEGIN;

CREATE TABLE IF NOT EXISTS ops_source_interval_backup_20261123 (
  id text PRIMARY KEY,
  interval_minutes integer,
  backed_up_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO ops_source_interval_backup_20261123 (id, interval_minutes)
SELECT id, interval_minutes
FROM sources
WHERE id IN (
  'rss-jiemian',
  'rss-sina-ent-hot',
  'rss-ftchinese-news',
  'rss-variety-tv',
  'rss-variety-streaming',
  'rss-variety-china',
  'rss-deadline-tv',
  'rss-deadline-international',
  'rss-thr-tv-news'
)
ON CONFLICT (id) DO NOTHING;

UPDATE sources SET interval_minutes = 360, updated_at = now()
WHERE id IN (
  'rss-jiemian',
  'rss-sina-ent-hot',
  'rss-variety-tv',
  'rss-variety-streaming',
  'rss-deadline-tv',
  'rss-thr-tv-news'
);

UPDATE sources SET interval_minutes = 240, updated_at = now()
WHERE id IN ('rss-variety-china', 'rss-deadline-international');

UPDATE sources SET interval_minutes = 180, updated_at = now()
WHERE id = 'rss-ftchinese-news';

COMMIT;
