#!/usr/bin/env bash
set -euo pipefail

compose=(docker compose --profile tailscale)
"${compose[@]}" up -d tailscale
id=$("${compose[@]}" ps -q tailscale)
started=$(docker inspect --format '{{.State.StartedAt}}' "$id")
for ((attempt=0; attempt<30; attempt++)); do
  if [[ $(docker inspect --format '{{.State.Health.Status}}' "$id") == healthy ]]; then
    echo 'Tailscale Serve is ready. Check the device address in the admin console.'
    exit 0
  fi
  link=$(docker logs --since "$started" "$id" 2>&1 |
    grep -Eo 'https://login\.tailscale\.com/a/[a-zA-Z0-9_-]+' | tail -1 || true)
  if [[ -n $link ]]; then
    printf 'Open this private sign-in link on your device.\n%s\n' "$link"
    echo 'After signing in, run make status and check the device in the admin console.'
    exit 0
  fi
  sleep 1
done
echo 'No login link or ready signal yet. Check make status and retry make setup-tailscale.' >&2
exit 1
