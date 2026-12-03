#!/bin/bash
# Read-only one-shot for parent: 2026-11-24 Asia/Shanghai full-day usage
# plus post-expiry effective budget. Do NOT install as cron. No model calls.
# Run at or after 2026-11-25 00:00 Asia/Shanghai.
set -euo pipefail
export TZ=Asia/Shanghai
OUT=${OUT:-/www/backup/duanjuradar-budget-t32u-20261124}
mkdir -p "$OUT"
STAMP=$(date '+%Y%m%d-%H%M%S')
echo "TIME=$(date '+%F %T %Z') utc=$(date -u '+%F %T UTC')"

SQL=/opt/duanjuradar/scripts/ops-usage-natural-day.sql
if [ ! -f "$SQL" ]; then
  echo "MISSING $SQL" >&2
  exit 1
fi

docker compose -p duanjuradar -f /opt/duanjuradar/docker-compose.prod.yml exec -T db \
  psql -U duanjuradar -d duanjuradar -v ON_ERROR_STOP=1 -P pager=off \
  -v start_ts='2026-11-23 16:00:00+00' \
  -v end_ts='2026-11-24 16:00:00+00' \
  -f - < "$SQL" | tee "$OUT/usage-2026-11-24-full-${STAMP}.txt"

echo "===== effective budget api ====="
docker exec -u 1000:1000 -w /app duanjuradar-api-1 \
  node --experimental-strip-types /app/scripts/ops-read-effective-budget.ts \
  | tee "$OUT/effective-after-expiry-api-${STAMP}.json"

echo "===== effective budget worker ====="
docker exec -u 1000:1000 -w /app duanjuradar-worker-1 \
  node --experimental-strip-types /app/scripts/ops-read-effective-budget.ts \
  | tee "$OUT/effective-after-expiry-worker-${STAMP}.json"

echo "===== health ====="
curl -fsS --max-time 15 http://127.0.0.1:13000/api/health; echo
echo VERIFY_DONE
