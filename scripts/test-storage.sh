#!/usr/bin/env bash
set -euo pipefail

./scripts/require-test-stack.sh

start=(docker compose up --wait --wait-timeout 90 --no-build --pull never web)
media() {
  docker run --rm --init --pull never --network none \
    --volumes-from "$(docker compose ps -q web)" \
    -v "$PWD/src/media:/work/src/media:ro" \
    -v "$PWD/scripts/test-media.ts:/work/scripts/test-media.ts:ro" \
    "$(docker compose images -q web)" node scripts/test-media.ts "$@"
}
health() {
  docker compose exec -T web node --input-type=module - "$@" < scripts/test-health.mjs
}
owner() {
  docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d unfinished \
    -c "UPDATE owners SET local_key='$1'"
}

"${start[@]}"
ids=$(media write)
read -r original thumbnail <<< "$ids"
docker compose down
"${start[@]}"
media read "$original" "$thumbnail"
health 200 "$original"
echo 'Both files survived recreation and the original stayed private.'

owner absent
health 503
owner local
health 200

docker compose stop db
health 503
docker compose start db
health 200

docker compose exec -T web chmod 0500 /media/thumbnails
health 503
docker compose exec -T web chmod 0700 /media/thumbnails
health 200
media read "$original" "$thumbnail"
echo 'Readiness recovered after each failure. Liveness stayed up.'
