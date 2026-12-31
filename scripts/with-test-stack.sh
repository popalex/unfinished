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

credentials=$(mktemp -d)
cleanup() {
  local status=0
  docker compose down --volumes || status=$?
  rm -f -- "$credentials/.env.database"
  rmdir "$credentials"
  return "$status"
}
trap cleanup EXIT
./scripts/database-env.sh "$credentials/.env.database"
export COMPOSE_ENV_FILES="$credentials/.env.database"
unset POSTGRES_PASSWORD APP_DB_PASSWORD
"$@"
