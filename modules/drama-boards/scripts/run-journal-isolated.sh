#!/bin/bash
# Isolated journal job: Python 3.13 and node from the existing worker image.
# Does not start/restart a worker, collect data, build the frontend or fetch covers.
# Joins the compose network and injects DATABASE_URL with host `db` (same as
# api/worker). `.env` has no DATABASE_URL; a raw `docker run --env-file` would
# fall back to 127.0.0.1:5432 and fail with ECONNREFUSED.
set -euo pipefail
ROOT="${DUANJU_RADAR_ROOT:-/opt/duanjuradar}"
cd "$ROOT"
exec 8>"$ROOT/var/boards-update/journal-only.lock"
flock -n 8 || { echo "journal already running"; exit 0; }
COMPOSE_FILE="$ROOT/docker-compose.prod.yml"
OVERRIDE_FILE="$ROOT/docker-compose.journal-writer.yml"
if [ ! -f "$COMPOSE_FILE" ] || [ ! -f "$OVERRIDE_FILE" ]; then
  echo "run-journal-isolated: missing $COMPOSE_FILE or $OVERRIDE_FILE" >&2
  exit 1
fi
# Forward hold/reuse flags if the caller set them. The writer also sets
# JOURNAL_HOLD_* when it execs the in-container Python assembler.
exec docker compose -f "$COMPOSE_FILE" -f "$OVERRIDE_FILE" \
  --env-file "$ROOT/.env" --project-directory "$ROOT" -p duanjuradar \
  run --rm --no-deps \
  -e NODE_ENV=production \
  -e NODE_OPTIONS=--max-old-space-size=192 \
  -e AIHOT_DATA_DIR=/data \
  -e "JOURNAL_REUSE_ONLY=${JOURNAL_REUSE_ONLY:-0}" \
  -e "JOURNAL_HOLD_SLUGS=${JOURNAL_HOLD_SLUGS:-}" \
  -e "JOURNAL_HOLD_DIR=${JOURNAL_HOLD_DIR:-}" \
  journal-writer \
  node modules/drama-boards/scripts/write-boards-journal.ts "$@"
