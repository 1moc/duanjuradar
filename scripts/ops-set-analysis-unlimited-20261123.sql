-- Temporary lift of llm/deepseek business caps until 2026-11-24 00:00 Asia/Shanghai
-- (2026-11-23T16:00:00.000Z). Baseline budgets.per_minute/hour/day stay 5/20/200.
-- After expiresAt, checkBudget uses the baseline again (survives restarts; must not stay unlimited).
-- Other services are not written here.

INSERT INTO settings (key, value, updated_by, updated_at)
VALUES
  ('budget.override.llm', jsonb_build_object(
    'expiresAt', '2026-11-23T16:00:00.000Z',
    'perMinute', NULL,
    'perHour', NULL,
    'perDay', NULL,
    'reason', 'today-only analysis unlimited until Beijing midnight 2026-11-24'
  ), 'ops-20261123f', now()),
  ('budget.override.deepseek', jsonb_build_object(
    'expiresAt', '2026-11-23T16:00:00.000Z',
    'perMinute', NULL,
    'perHour', NULL,
    'perDay', NULL,
    'reason', 'today-only analysis unlimited until Beijing midnight 2026-11-24'
  ), 'ops-20261123f', now())
ON CONFLICT (key) DO UPDATE SET
  value = EXCLUDED.value,
  updated_by = EXCLUDED.updated_by,
  updated_at = EXCLUDED.updated_at;

SELECT key, value, updated_by, updated_at FROM settings WHERE key LIKE 'budget.override.%';
SELECT service, per_minute, per_hour, per_day FROM budgets ORDER BY service;
