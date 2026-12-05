#!/bin/bash
# Hema (河马) and Xifan (西饭) catalog refresh. Crontab (Asia/Shanghai): 11:00 and 22:00.
# Own lock: partners-update.lock. Does not call daily_update.sh or douyin_update.sh,
# and does not take daily-update.lock or douyin-update.lock.
set -euo pipefail
ROOT="${DUANJU_RADAR_ROOT:-/opt/duanjuradar}"
LOG_DIR="${PARTNERS_LOG_DIR:-$ROOT/var/partners-update}"
mkdir -p "$LOG_DIR"
LOCK="${PARTNERS_LOCK_FILE:-$LOG_DIR/partners-update.lock}"
base="$(basename "$LOCK")"
if [ "$base" = "daily-update.lock" ] || [ "$base" = "douyin-update.lock" ]; then
  echo "$(date '+%F %T %z') refusing to take $base" | tee -a "$LOG_DIR/cron.log"
  exit 1
fi
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
exec 9>"$LOCK"
if ! flock -n 9; then
  echo "$(date '+%F %T %z') another partners update is running; exit" | tee -a "$LOG_DIR/cron.log"
  exit 0
fi
export DUANJU_RADAR_ROOT="$ROOT"
export TZ="${TZ:-Asia/Shanghai}"
if [ -z "${PARTNERS_NODE:-}" ]; then
  if command -v node >/dev/null 2>&1; then
    PARTNERS_NODE="$(command -v node)"
  fi
fi
if [ -z "${PARTNERS_NODE:-}" ]; then
  echo "$(date '+%F %T %z') node not found" | tee -a "$LOG_DIR/cron.log"
  exit 127
fi
TIMEOUT_SEC="${PARTNERS_TIMEOUT_SEC:-10800}"
cd "$ROOT"
if command -v timeout >/dev/null 2>&1; then
  timeout --signal=TERM --kill-after=30 "$TIMEOUT_SEC" "$PARTNERS_NODE" "$SCRIPT_DIR/partners_update.ts"
else
  "$PARTNERS_NODE" "$SCRIPT_DIR/partners_update.ts"
fi
