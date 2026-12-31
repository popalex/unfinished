#!/usr/bin/env bash
set -euo pipefail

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
sql "SET ROLE unfinished_web; UPDATE owners SET theme='dark' WHERE local_key='local'"
if sql "SET ROLE unfinished_web; DELETE FROM owners" 2>/dev/null; then
  echo 'The web role must not delete owners.' >&2
  exit 1
fi
docker compose down
"${start[@]}" web
[[ $(sql 'SELECT count(*) FROM owners') == 1 ]]
[[ $(sql "SELECT id FROM owners WHERE theme='dark'") == "$owner" ]]
echo 'Migration failure blocked startup. Owner and theme survived recreation.'
