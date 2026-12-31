#!/usr/bin/env bash
set -euo pipefail

./scripts/database-env.sh .env.database
unset POSTGRES_PASSWORD APP_DB_PASSWORD
files=()
if [[ -f .env ]]; then files+=(--env-file .env); fi
exec docker compose "${files[@]}" --env-file .env.database up "$@"
