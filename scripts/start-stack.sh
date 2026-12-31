#!/usr/bin/env bash
set -euo pipefail

./scripts/database-env.sh .env.database
files=(--env-file .env.database)
if [[ -f .env ]]; then files+=(--env-file .env); fi
exec docker compose "${files[@]}" up "$@"
