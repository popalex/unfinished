#!/usr/bin/env bash
set -euo pipefail

nonce=$(od -An -N12 -tx1 /dev/urandom | tr -d '[:space:]')
[[ $nonce =~ ^[0-9a-f]{24}$ ]] || exit 1
export COMPOSE_PROJECT_NAME="imagegen-e2e-$nonce"
export COMPOSE_FILE=compose.yaml:compose.e2e.yaml COMPOSE_DISABLE_ENV_FILE=1 COMPOSE_PROFILES=""
./scripts/check-ports.sh
label="label=com.docker.compose.project=$COMPOSE_PROJECT_NAME"
containers=$(docker ps -aq --filter "$label")
networks=$(docker network ls -q --filter "$label")
volumes=$(docker volume ls -q --filter "$label")
images=$(docker image ls -q "${COMPOSE_PROJECT_NAME}-web")
if [[ -n $containers$networks$volumes$images ]]; then
  echo 'The test project already exists. Refusing to reuse it.' >&2
  exit 1
fi

trap 'docker compose down' EXIT
docker compose up --wait --wait-timeout 90 --no-build --pull never web
docker run --rm --init --pull never --network "${COMPOSE_PROJECT_NAME}_web" \
  --user "$(id -u):$(id -g)" -v "$PWD:/work:ro" -v /work/node_modules \
  -v "$PWD/playwright-report:/work/playwright-report" \
  -e APP_URL=http://web:3000 -e PLAYWRIGHT_HTML_OUTPUT_DIR=/work/playwright-report/app \
  "$1" pnpm test:e2e --output=/tmp/results
