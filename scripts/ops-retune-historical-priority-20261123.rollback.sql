-- Restore extract/analyse job priorities from the pre-retune backup.
UPDATE pgboss.job j
SET priority = b.priority
FROM ops_historical_priority_backup_20261123 b
WHERE j.id = b.id
  AND j.state IN ('created', 'retry')
  AND j.priority IS DISTINCT FROM b.priority;

SELECT j.priority, count(*) AS jobs
FROM pgboss.job j
JOIN ops_historical_priority_backup_20261123 b ON b.id = j.id
WHERE j.state IN ('created', 'retry')
GROUP BY j.priority
ORDER BY j.priority DESC;
