-- Allow NRTA homepage 「工作动态」(col114) links already matched by web-nrta-policy's
-- .cenetr21 li selector. Reversible. Does not change selection thresholds or historical rules.
-- Delay the next fetch so this does not compete with the official analyze retry at 11:41 CST.

CREATE TABLE IF NOT EXISTS ops_nrta_col114_backup_20261123 AS
SELECT id, config, next_fetch_at, now() AS backed_up_at
FROM sources
WHERE id = 'web-nrta-policy';

UPDATE sources
SET config = jsonb_set(
      config,
      '{allowUrlPrefixes}',
      (
        SELECT jsonb_agg(to_jsonb(u) ORDER BY ord)
        FROM (
          SELECT u, min(ord) AS ord
          FROM (
            SELECT value #>> '{}' AS u, ordinality AS ord
            FROM jsonb_array_elements(config->'allowUrlPrefixes') WITH ORDINALITY
            UNION ALL
            SELECT 'https://www.nrta.gov.cn/col/col114/', 25
          ) s
          GROUP BY u
        ) d
      )
    ),
    next_fetch_at = TIMESTAMPTZ '2026-11-23 05:00:00+00'  -- 13:00 CST, after the reserved official analyze window
WHERE id = 'web-nrta-policy'
  AND NOT coalesce(config->'allowUrlPrefixes', '[]'::jsonb) @> '["https://www.nrta.gov.cn/col/col114/"]'::jsonb;

-- If the prefix was already present, still postpone this source's next fetch once.
UPDATE sources
SET next_fetch_at = TIMESTAMPTZ '2026-11-23 05:00:00+00'
WHERE id = 'web-nrta-policy'
  AND next_fetch_at < TIMESTAMPTZ '2026-11-23 05:00:00+00';

SELECT id,
       config->'allowUrlPrefixes' AS allow_prefixes,
       next_fetch_at AT TIME ZONE 'Asia/Shanghai' AS next_fetch_cst
FROM sources WHERE id = 'web-nrta-policy';
