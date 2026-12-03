#!/bin/bash
# Atomically sync apps/web/public/boards-app -> apps/web/build/client/boards-app.
# Public is the publish destination of daily_update; /boards-app static is served
# from build/client. Never copies an older tree over a newer one.
# When called from daily_update.sh (which already holds the update lock), set
# SYNC_SKIP_LOCK=1. Standalone runs take the same flock.
set -euo pipefail

ROOT="${DUANJU_RADAR_ROOT:-/opt/duanjuradar}"
SRC="${BOARDS_APP_PUBLIC:-$ROOT/apps/web/public/boards-app}"
PARENT="$ROOT/apps/web/build/client"
DEST="${BOARDS_APP_CLIENT:-$PARENT/boards-app}"
LOG_DIR="${LOG_DIR:-$ROOT/var/boards-update}"
mkdir -p "$LOG_DIR"
LOG="${SYNC_LOG:-$LOG_DIR/sync-boards-app-to-client.log}"
LOCK="${LOCK_FILE:-$LOG_DIR/daily-update.lock}"
TMP="$PARENT/boards-app.next"
OLD="$PARENT/boards-app.prev"

ts() { date '+%F %T %z'; }
say() { echo "$(ts) $*" | tee -a "$LOG"; }

need_lock=1
if [ "${SYNC_SKIP_LOCK:-}" = "1" ] || [ "${SYNC_SKIP_LOCK:-}" = "true" ]; then
  need_lock=0
fi
if [ "$need_lock" = "1" ]; then
  mkdir -p "$(dirname "$LOCK")"
  exec 8>"$LOCK"
  if ! flock -n 8; then
    say "another boards update holds the lock; skip sync"
    exit 0
  fi
fi

cleanup_tmp() {
  if [ -e "$TMP" ]; then
    rm -rf "$TMP"
  fi
}

python3 - "$SRC" "$DEST" <<'PY' || { say "preflight refused: public is missing or older than client"; exit 1; }
import json, sys
from pathlib import Path
src, dest = Path(sys.argv[1]), Path(sys.argv[2])
sp = src / "data/hongguo/status.json"
if not src.is_dir() or not sp.is_file():
    print("public status missing", file=sys.stderr)
    sys.exit(2)
pub = json.loads(sp.read_text())
pub_date = pub.get("latest_date") or ""
cli_date = ""
cp = dest / "data/hongguo/status.json"
if cp.is_file():
    cli_date = (json.loads(cp.read_text()).get("latest_date") or "")
if not pub_date:
    print("public latest_date empty", file=sys.stderr)
    sys.exit(2)
if cli_date and pub_date < cli_date:
    print(f"refuse: public {pub_date} older than client {cli_date}", file=sys.stderr)
    sys.exit(2)
print(f"preflight ok public={pub_date} client={cli_date or 'none'}")
PY

if [ ! -d "$PARENT" ]; then
  say "missing parent $PARENT"
  exit 1
fi
if [ ! -d "$DEST" ]; then
  say "missing dest $DEST"
  exit 1
fi

cleanup_tmp
# leftover prev from a failed switch should not block, but never delete dest
if [ -e "$OLD" ]; then
  say "removing leftover $OLD"
  rm -rf "$OLD"
fi

say "rsync $SRC/ -> $TMP/"
rsync -a --delete -- "$SRC/" "$TMP/"

python3 - "$SRC" "$TMP" <<'PY' || { say "staging verification failed; leaving dest unchanged"; rm -rf "$TMP"; exit 1; }
import hashlib, json, sys
from pathlib import Path
src, tmp = Path(sys.argv[1]), Path(sys.argv[2])
rels = [
    "data/hongguo/status.json",
    "editorial/highlights.json",
    "journal/issues/day-2026-11-28.md",
    "journal/issues/week-2026-11-16.md",
    "journal/issues/month-2026-11-01.md",
]
def sha(p):
    if not p.is_file():
        return None
    return hashlib.sha256(p.read_bytes()).hexdigest()
st = json.loads((tmp / "data/hongguo/status.json").read_text())
if st.get("latest_date") != json.loads((src / "data/hongguo/status.json").read_text()).get("latest_date"):
    print("staging latest_date mismatch", file=sys.stderr)
    sys.exit(2)
for rel in rels:
    a, b = sha(src/rel), sha(tmp/rel)
    if a != b:
        print(f"staging hash mismatch {rel}", file=sys.stderr)
        sys.exit(2)
print("staging verified latest_date="+st.get("latest_date",""))
PY

say "atomic switch dest -> prev, staging -> dest"
if mv "$DEST" "$OLD" && mv "$TMP" "$DEST"; then
  say "switch ok"
else
  say "switch failed; attempting restore"
  if [ ! -d "$DEST" ] && [ -d "$OLD" ]; then
    mv "$OLD" "$DEST" || true
  fi
  cleanup_tmp
  exit 1
fi

# dest is live; drop prev after a successful switch (rollback tarball is the backup)
rm -rf "$OLD"
say "sync complete public -> build/client"
exit 0
