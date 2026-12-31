#!/usr/bin/env bash
set -euo pipefail

docker compose up --wait --wait-timeout 90 --no-build --pull never web
docker run --rm --init --pull never --network "${COMPOSE_PROJECT_NAME}_web" \
  --user "$(id -u):$(id -g)" -v "$PWD:/work:ro" -v /work/node_modules \
  -v "$PWD/playwright-report:/work/playwright-report" \
  -e APP_URL=http://web:3000 -e PLAYWRIGHT_HTML_OUTPUT_DIR=/work/playwright-report/app \
  "$1" pnpm test:e2e --output=/tmp/results
