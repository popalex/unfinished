#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
context="$tmp/context"
mkdir -p "$context"
cp .dockerignore "$context/"
printf 'FROM scratch\nCOPY . /\n' > "$context/Dockerfile"

excluded=(
  .pnpm-store/v10/index apps/web/.pnpm-store/v11/files/sample
  .env .env.database .env.local apps/web/.env apps/web/.env.production
  .npmrc apps/web/.npmrc cert.pem apps/web/private.key
  node_modules/library apps/web/node_modules/library apps/web/.next/server.js
  .git/config .tailscale/state data/image.png uploads/reference.png
  designs/index.html playwright-report/index.html test-results/trace.zip
  worker/.venv/pyvenv.cfg worker/__pycache__/handler.pyc
)
included=(package.json pnpm-lock.yaml apps/web/page.tsx worker/handler.py)
for path in "${excluded[@]}" "${included[@]}"; do
  mkdir -p "$context/$(dirname "$path")"
  printf '%s\n' "$path" > "$context/$path"
done

BUILDX_GIT_INFO=false docker buildx build --network=none --output="type=local,dest=$tmp/result" "$context"
for path in "${excluded[@]}"; do
  if [[ -e "$tmp/result/$path" ]]; then
    echo "Unexpected file in Docker build: $path" >&2
    exit 1
  fi
done
for path in "${included[@]}"; do
  cmp "$context/$path" "$tmp/result/$path"
done
echo "Docker excluded ${#excluded[@]} local files and kept ${#included[@]} build inputs."
