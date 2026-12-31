#!/usr/bin/env bash
set -euo pipefail

if [[ ${COMPOSE_PROJECT_NAME:-} != imagegen-e2e-* || ${COMPOSE_FILE:-} != compose.yaml:compose.e2e.yaml || -z ${COMPOSE_ENV_FILES:-} ]]; then
  echo 'Run make test-integration to create an isolated database.' >&2
  exit 1
fi

browser=$1
preference() {
  docker run --rm --init --pull never --network "${COMPOSE_PROJECT_NAME}_backend" \
    --user "$(id -u):$(id -g)" -v "$PWD/scripts:/work/scripts:ro" \
    --env-file "$COMPOSE_ENV_FILES" "$browser" node scripts/test-preference.ts "$1"
}

start=(docker compose up --wait --wait-timeout 90 --no-build --pull never)
sql() {
  docker compose exec -T db psql -v ON_ERROR_STOP=1 -At -U postgres -d unfinished -c "$1"
}

"${start[@]}" db
if APP_DB_PASSWORD=invalid "${start[@]}" web; then
  echo 'Web startup unexpectedly succeeded with an invalid migrator configuration.' >&2
  exit 1
fi
[[ -z $(docker compose ps -q web) ]]
docker compose logs migrate | grep -q 'Missing or invalid APP_DB_PASSWORD'
docker compose rm -f migrate
"${start[@]}" web
owner=$(sql "SELECT id FROM owners WHERE local_key='local' AND theme='system'")
[[ -n $owner ]]
preference save
if sql "SET ROLE unfinished_web; DELETE FROM owners" 2>/dev/null; then
  echo 'The web role must not delete owners.' >&2
  exit 1
fi
docker compose down
"${start[@]}" web
[[ $(sql 'SELECT count(*) FROM owners') == 1 ]]
[[ $(sql "SELECT id FROM owners WHERE theme='dark'") == "$owner" ]]
preference recover
[[ $(sql "SELECT id FROM owners WHERE theme='light'") == "$owner" ]]
echo 'Migration failure blocked startup. Owner and theme survived recreation.'
