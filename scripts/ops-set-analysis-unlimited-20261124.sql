-- Temporary lift of llm/deepseek business caps until 2026-11-25 00:00 Asia/Shanghai
-- (2026-11-24T16:00:00.000Z). Baseline budgets.per_minute/hour/day stay 5/20/200.
-- After expiresAt, checkBudget uses the baseline again. Other services are not written.

INSERT INTO settings (key, value, updated_by, updated_at)
VALUES
  ('budget.override.llm', jsonb_build_object(
    'expiresAt', '2026-11-24T16:00:00.000Z',
    'perMinute', NULL,
    'perHour', NULL,
    'perDay', NULL,
    'reason', 't32u extend analysis unlimited until Beijing midnight 2026-11-25'
  ), 'ops-20261124-t32u', now()),
  ('budget.override.deepseek', jsonb_build_object(
    'expiresAt', '2026-11-24T16:00:00.000Z',
    'perMinute', NULL,
    'perHour', NULL,
    'perDay', NULL,
    'reason', 't32u extend analysis unlimited until Beijing midnight 2026-11-25'
  ), 'ops-20261124-t32u', now())
ON CONFLICT (key) DO UPDATE SET
  value = EXCLUDED.value,
  updated_by = EXCLUDED.updated_by,
  updated_at = EXCLUDED.updated_at;

SELECT key, value, updated_by, updated_at AT TIME ZONE 'Asia/Shanghai' AS updated_bj FROM settings WHERE key LIKE 'budget.override.%';
SELECT service, per_minute, per_hour, per_day FROM budgets ORDER BY service;
