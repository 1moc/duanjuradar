#!/bin/bash
# Host entry for 短剧雷达榜单日更。由 crontab 在 Asia/Shanghai 的
# 10:25、11:40、14:10、17:00、21:00 调用；用 flock 保证同时只有一次采集。
# 海报未缓存完或期刊未写完不会覆盖线上有效数据。
set -euo pipefail
ROOT="${DUANJU_RADAR_ROOT:-/opt/duanjuradar}"
LOG_DIR="${LOG_DIR:-$ROOT/var/boards-update}"
mkdir -p "$LOG_DIR"
LOCK="${LOCK_FILE:-$LOG_DIR/daily-update.lock}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
exec 9>"$LOCK"
if ! flock -n 9; then
  echo "$(date '+%F %T %z') another boards update is running; exit" | tee -a "$LOG_DIR/cron.log"
  exit 0
fi
# 采集约 10–15 分钟，再加上海报缓存与期刊编写，总超时 60 分钟。
TIMEOUT_SEC="${TIMEOUT_SEC:-3600}"
export DUANJU_RADAR_ROOT="$ROOT" ROOT LOG_DIR SITE_ROOT="${SITE_ROOT:-$ROOT}"
# 期刊走站点统一模型与回执，在 worker 容器内执行（容器已有密钥，不在宿主机明文调用）。
if [ -z "${JOURNAL_CMD:-}" ]; then
  if [ -x "$(command -v docker)" ] && [ -f "$ROOT/docker-compose.prod.yml" ]; then
    export JOURNAL_CMD="$ROOT/modules/drama-boards/scripts/run-journal-isolated.sh --today $(date +%F) --publish"
  elif [ -x "$(command -v docker)" ] && [ -f "$ROOT/docker-compose.yml" ]; then
    export JOURNAL_CMD="docker compose -f $ROOT/docker-compose.yml --project-directory $ROOT -p duanjuradar exec -T worker node --env-file-if-exists=.env modules/drama-boards/scripts/write-boards-journal.ts --publish"
  fi
fi
if [ -z "${RADAR_PYTHON:-}" ]; then
  if [ -x "$ROOT/bin/radar-python" ]; then
    export RADAR_PYTHON="$ROOT/bin/radar-python"
  else
    for c in python3.13 python3.12 python3.11; do
      if command -v "$c" >/dev/null 2>&1; then export RADAR_PYTHON="$c"; break; fi
    done
  fi
fi
# Capture the updater exit code so a later client sync still runs after publish,
# including days when the journal writer exits non-zero.
set +e
if command -v timeout >/dev/null 2>&1; then
  timeout --signal=TERM --kill-after=30 "$TIMEOUT_SEC" python3 "$SCRIPT_DIR/daily_update.py" "$@"
else
  python3 "$SCRIPT_DIR/daily_update.py" "$@"
fi
rc=$?
set -e
# daily_update writes apps/web/public/boards-app; /boards-app static is served
# from build/client. Mirror the published tree so cron-only days do not lag.
# Lock is already held by this script.
if [ -x "$SCRIPT_DIR/sync-boards-app-to-client.sh" ]; then
  if ! SYNC_SKIP_LOCK=1 "$SCRIPT_DIR/sync-boards-app-to-client.sh"; then
    echo "$(date '+%F %T %z') sync-boards-app-to-client failed; public may be ahead of build/client" | tee -a "$LOG_DIR/cron.log"
  fi
else
  echo "$(date '+%F %T %z') sync-boards-app-to-client.sh missing; skip" | tee -a "$LOG_DIR/cron.log"
fi
exit "$rc"
