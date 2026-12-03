-- Restore web-nrta-policy config and next_fetch_at from the backup taken before col114 was added.
UPDATE sources s
SET config = b.config,
    next_fetch_at = b.next_fetch_at
FROM ops_nrta_col114_backup_20261123 b
WHERE s.id = b.id AND s.id = 'web-nrta-policy';

SELECT id,
       config->'allowUrlPrefixes' AS allow_prefixes,
       next_fetch_at AT TIME ZONE 'Asia/Shanghai' AS next_fetch_cst
FROM sources WHERE id = 'web-nrta-policy';
