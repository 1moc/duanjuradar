#!/bin/bash
set -euo pipefail
cd /opt/duanjuradar
docker compose -f docker-compose.prod.yml --env-file .env exec -T db \
  psql -U duanjuradar -d duanjuradar -v ON_ERROR_STOP=0 \
  < /opt/duanjuradar/ops-diag-hotspots2.sql \
  > /tmp/ops-diag-hotspots2.out 2>&1
echo PSQL_EXIT:$?
wc -l /tmp/ops-diag-hotspots2.out
