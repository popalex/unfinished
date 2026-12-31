#!/usr/bin/env bash
set -euo pipefail

export COMPOSE_PROJECT_NAME="imagegen-e2e-$$"
export COMPOSE_FILE=compose.yaml COMPOSE_DISABLE_ENV_FILE=1 COMPOSE_PROFILES=""
./scripts/check-ports.sh
trap 'docker compose down --volumes --rmi local' EXIT
docker compose up --wait --build web
mkdir -p playwright-report
docker run --rm --init --network "${COMPOSE_PROJECT_NAME}_web" \
  --user "$(id -u):$(id -g)" -v "$PWD:/work:ro" -v /work/node_modules \
  -v "$PWD/playwright-report:/work/playwright-report" \
  -e APP_URL=http://web:3000 -e PLAYWRIGHT_HTML_OUTPUT_DIR=/work/playwright-report/app \
  "$1" pnpm test:e2e --output=/tmp/results
