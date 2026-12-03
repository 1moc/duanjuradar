-- Restore llm/deepseek long-term baseline to 5/20/200 and the pre-t45u note.
-- Re-applies NOT NULL only after every budgets row again has numeric caps.
-- Does not rewrite the already-expired t32u override rows.
-- Does not touch receipts or other services.

BEGIN;

UPDATE budgets
SET per_minute = 5,
    per_hour = 20,
    per_day = 200,
    note = 'Operator set a standing daily cap of 200 on 2026-11-23; minute 5 / hour 20 unchanged.',
    updated_at = now()
WHERE service IN ('llm', 'deepseek');

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM budgets
    WHERE per_minute IS NULL OR per_hour IS NULL OR per_day IS NULL
  ) THEN
    RAISE EXCEPTION 'null caps remain on budgets; not restoring NOT NULL';
  END IF;
END $$;

ALTER TABLE budgets
  ALTER COLUMN per_minute SET NOT NULL,
  ALTER COLUMN per_hour SET NOT NULL,
  ALTER COLUMN per_day SET NOT NULL;

INSERT INTO audit_log (actor, action, subject, reason, before, after)
VALUES
  ('ops-20261125-t45u-rollback', 'budget.update', 'budget:llm',
   'rollback t45u: restore standing 5/20/200 caps',
   jsonb_build_object('per_minute', NULL, 'per_hour', NULL, 'per_day', NULL),
   jsonb_build_object('per_minute', 5, 'per_hour', 20, 'per_day', 200)),
  ('ops-20261125-t45u-rollback', 'budget.update', 'budget:deepseek',
   'rollback t45u: restore standing 5/20/200 caps',
   jsonb_build_object('per_minute', NULL, 'per_hour', NULL, 'per_day', NULL),
   jsonb_build_object('per_minute', 5, 'per_hour', 20, 'per_day', 200));

SELECT column_name, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'budgets'
  AND column_name IN ('per_minute', 'per_hour', 'per_day')
ORDER BY column_name;

SELECT service, per_minute, per_hour, per_day, note,
       updated_at AT TIME ZONE 'Asia/Shanghai' AS updated_bj
FROM budgets
ORDER BY service;

COMMIT;
