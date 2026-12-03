-- Remove the 2026-11-23 one-time manual ingest source and its three verified articles
-- only if they still belong to that source and have no later analyses you need to keep.
-- Review the SELECT first if unsure. Does not touch the 13 auto-collect sources.

CREATE TABLE IF NOT EXISTS ops_manual_verified_articles_backup_20261123 AS
SELECT a.*
FROM articles a
WHERE a.source_id = 'external-manual-verified-20261123';

CREATE TABLE IF NOT EXISTS ops_manual_verified_source_backup_20261123 AS
SELECT s.*
FROM sources s
WHERE s.id = 'external-manual-verified-20261123';

DELETE FROM articles
WHERE source_id = 'external-manual-verified-20261123'
  AND url IN (
    'https://news.bjd.com.cn/2026/11/22/12039323.shtml',
    'https://www.nbd.com.cn/articles/2026-11-22/4655166.html',
    'https://www.henandaily.cn/news/2026/1123/1269003.html'
  );

DELETE FROM sources
WHERE id = 'external-manual-verified-20261123'
  AND NOT EXISTS (SELECT 1 FROM articles WHERE source_id = 'external-manual-verified-20261123');
