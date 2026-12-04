#!/bin/bash
# Host entry for the Douyin guest snapshot. Crontab (Asia/Shanghai): 09:00, 14:00, 20:00.
# Separate lock and log from the Hongguo daily update. Does not call daily_update.sh.
set -euo pipefail
ROOT="${DUANJU_RADAR_ROOT:-/opt/duanjuradar}"
LOG_DIR="${DOUYIN_LOG_DIR:-$ROOT/var/douyin-update}"
mkdir -p "$LOG_DIR"
LOCK="${DOUYIN_LOCK_FILE:-$LOG_DIR/douyin-update.lock}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
exec 9>"$LOCK"
if ! flock -n 9; then
  echo "$(date '+%F %T %z') another douyin update is running; exit" | tee -a "$LOG_DIR/cron.log"
  exit 0
fi
export DUANJU_RADAR_ROOT="$ROOT"
if [ -z "${DOUYIN_PYTHON:-}" ]; then
  if [ -x "$ROOT/bin/radar-python" ]; then
    DOUYIN_PYTHON="$ROOT/bin/radar-python"
  else
    for c in python3.13 python3.12 python3.11 python3; do
      if command -v "$c" >/dev/null 2>&1; then DOUYIN_PYTHON="$c"; break; fi
    done
  fi
fi
if [ -z "${DOUYIN_PYTHON:-}" ]; then
  echo "$(date '+%F %T %z') python3.13 not found" | tee -a "$LOG_DIR/cron.log"
  exit 127
fi
TIMEOUT_SEC="${DOUYIN_TIMEOUT_SEC:-180}"
if command -v timeout >/dev/null 2>&1; then
  timeout --signal=TERM --kill-after=20 "$TIMEOUT_SEC" "$DOUYIN_PYTHON" "$SCRIPT_DIR/douyin_update.py"
else
  "$DOUYIN_PYTHON" "$SCRIPT_DIR/douyin_update.py"
fi
