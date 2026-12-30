#!/usr/bin/env bash
set -euo pipefail

docker compose --profile '*' config --format json | jq -e '
  .services | to_entries |
  if length == 0 then error("No Compose services found") else . end |
  map(select((.value.ports // [] | length) > 0 or .value.network_mode == "host") | .key) |
  if length == 0 then true
  else error("Published ports or host networking in " + join(", ")) end
' >/dev/null
