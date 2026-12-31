#!/usr/bin/env bash
set -euo pipefail

mode=${1:-setup}
host=$(docker compose config --environment | sed -n 's/^DEV_HOST=//p')
services=$(docker compose config --services)
compose=(docker compose --profile tailscale)

if [[ $host =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.ts\.net$ ]]; then
  export TS_HOSTNAME="${BASH_REMATCH[1]}"
elif [[ $host == *.ts.net || $host == *:* || $host == */* ]]; then
  echo 'Set DEV_HOST to the full device DNS name without a scheme, port or path.' >&2
  exit 1
elif [[ $mode == --dev ]] && ! grep -qx tailscale <<<"$services"; then
  "${compose[@]}" stop tailscale
  exit 0
fi

"${compose[@]}" up -d tailscale
id=$("${compose[@]}" ps -q tailscale)
started=$(docker inspect --format '{{.State.StartedAt}}' "$id")
limit=30
if [[ $mode == --dev ]]; then limit=300; fi
shown=""
for ((attempt=0; attempt<limit; attempt++)); do
  if [[ $(docker inspect --format '{{.State.Health.Status}}' "$id") == healthy ]]; then
    echo 'Tailscale Serve is ready.'
    if [[ -n ${TS_HOSTNAME:-} && -n $host ]]; then
      printf 'Expected address after web startup: https://%s\n' "$host"
    fi
    exit 0
  fi
  link=$(docker logs --since "$started" "$id" 2>&1 |
    grep -Eo 'https://login\.tailscale\.com/a/[a-zA-Z0-9_-]+' | tail -1 || true)
  if [[ -n $link && $link != "$shown" ]]; then
    printf 'Open this private sign-in link on your device.\n%s\n' "$link"
    if [[ $mode != --dev ]]; then exit 0; fi
    shown=$link
    echo 'Waiting for sign-in and Tailscale Serve readiness.'
  fi
  sleep 1
done
echo 'Tailscale Serve did not become ready. Check make status and retry make setup-tailscale.' >&2
exit 1
