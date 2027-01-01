#!/usr/bin/env bash
set -euo pipefail

if [[ ! ${UNFINISHED_WORKER_KEY:-} =~ ^[0-9a-f]{64}$ ]]; then
  echo 'Missing or invalid UNFINISHED_WORKER_KEY' >&2
  exit 1
fi

# Keep the upstream debug API and SSH server off.
unset SERVE_API_LOCALLY PUBLIC_KEY
python -I /unfinished/prepare_models.py
unset HF_TOKEN
exec /start.sh
