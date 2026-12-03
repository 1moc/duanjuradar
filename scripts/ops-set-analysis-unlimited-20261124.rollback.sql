-- Restore the pre-t32u override rows (already expired at 2026-11-23T16:00:00.000Z),
-- so checkBudget again uses baseline 5/20/200. Does not change budgets table rows.
INSERT INTO settings (key, value, updated_by, updated_at)
VALUES
  ('budget.override.llm', jsonb_build_object(
    'expiresAt', '2026-11-23T16:00:00.000Z',
    'perMinute', NULL,
    'perHour', NULL,
    'perDay', NULL,
    'reason', 'today-only analysis unlimited until Beijing midnight 2026-11-24'
  ), 'ops-20261124-t32u-rollback', now()),
  ('budget.override.deepseek', jsonb_build_object(
    'expiresAt', '2026-11-23T16:00:00.000Z',
    'perMinute', NULL,
    'perHour', NULL,
    'perDay', NULL,
    'reason', 'today-only analysis unlimited until Beijing midnight 2026-11-24'
  ), 'ops-20261124-t32u-rollback', now())
ON CONFLICT (key) DO UPDATE SET
  value = EXCLUDED.value,
  updated_by = EXCLUDED.updated_by,
  updated_at = EXCLUDED.updated_at;

SELECT key, value, updated_by, updated_at AT TIME ZONE 'Asia/Shanghai' AS updated_bj FROM settings WHERE key LIKE 'budget.override.%';
SELECT service, per_minute, per_hour, per_day FROM budgets ORDER BY service;
