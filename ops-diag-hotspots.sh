#!/bin/bash
set -euo pipefail
cd /opt/duanjuradar
# Host file is bind-mounted into api/web, not db. Pipe SQL on stdin.
docker compose -f docker-compose.prod.yml --env-file .env exec -T db \
  psql -U duanjuradar -d duanjuradar -v ON_ERROR_STOP=0 \
  < /opt/duanjuradar/ops-diag-hotspots.sql \
  > /tmp/ops-diag-hotspots.out 2>&1
echo PSQL_EXIT:$?
wc -l /tmp/ops-diag-hotspots.out
# leave the file for retrieval
