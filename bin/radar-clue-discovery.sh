#!/bin/bash
set -euo pipefail
export TZ=Asia/Shanghai
STAMP=$(date "+%Y%m%d-%H%M%S")
LOG=/www/backup/duanjuradar-clue-discovery-$STAMP.log
mkdir -p /opt/duanjuradar/var
LOCK=/opt/duanjuradar/var/clue-discovery.lock
exec 9>"$LOCK"
if ! flock -n 9; then
  echo "TIME=$(date "+%F %T %Z")" | tee -a "$LOG"
  echo LOCK=CLUE_DISCOVERY_HELD | tee -a "$LOG"
  exit 20
fi
exec >>"$LOG" 2>&1
echo "TIME=$(date "+%F %T %Z")"
echo "LOCK_PATH=$LOCK"
AVAIL=$(awk "/MemAvailable/{print \$2}" /proc/meminfo)
echo "MemAvailable_kB=$AVAIL"
if [ "${AVAIL:-0}" -lt 1048576 ]; then
  echo PREFLIGHT=INSUFFICIENT_MEM
  echo "Need MemAvailable >= 1024MiB before starting the 768MiB renderer."
  exit 30
fi
held=0
if command -v lsof >/dev/null 2>&1; then
  for c in /opt/duanjuradar/var/daily-update.lock /opt/duanjuradar/data/daily-update.lock; do
    if [ -e "$c" ] && lsof "$c" >/dev/null 2>&1; then held=1; lsof "$c" || true; fi
  done
  if [ "$held" -eq 1 ]; then echo LOCK=BOARDS_HOLDERS; exit 20; fi
  echo LOCK=NO_BOARDS_HOLDERS
fi
if docker ps --format "{{.Names}}" | grep -qx "duanjuradar-clue-renderer-run"; then
  echo RENDERER_ALREADY_RUNNING
  exit 0
fi
cd /opt/duanjuradar
docker compose -p duanjuradar -f docker-compose.prod.yml --profile clue-renderer run --rm --no-deps --name duanjuradar-clue-renderer-run clue-renderer
echo RENDERER_DONE
