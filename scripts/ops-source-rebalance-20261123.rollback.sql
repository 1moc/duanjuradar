-- Restore source intervals from the backup taken by ops-source-rebalance-20261123.sql.
BEGIN;
UPDATE sources s
SET interval_minutes = b.interval_minutes, updated_at = now()
FROM ops_source_interval_backup_20261123 b
WHERE s.id = b.id;
COMMIT;
