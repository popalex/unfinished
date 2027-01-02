#!/usr/bin/env bash
set -euo pipefail

if [[ ! ${UNFINISHED_WORKER_KEY:-} =~ ^[0-9a-f]{64}$ ]]; then
  echo 'Missing or invalid UNFINISHED_WORKER_KEY' >&2
  exit 1
fi

unset SERVE_API_LOCALLY PUBLIC_KEY
started=$SECONDS
# Check the GPU before spending time on the model cache.
env -u UNFINISHED_WORKER_KEY -u HF_TOKEN timeout -k 5 60 python -I -c \
  'import torch
(torch.zeros(8, device="cuda") + 1).sum().item()
print(f"GPU {torch.cuda.get_device_name()} CUDA {torch.version.cuda}")'
gpu_ready=$SECONDS
echo "Startup GPU check elapsed=$((gpu_ready - started))s"
# A blocked volume read can keep a thread alive past Python's alarm.
timeout -k 5 605 python -I /unfinished/prepare_models.py
unset HF_TOKEN
export -n UNFINISHED_WORKER_KEY
models_ready=$SECONDS
echo "Startup model setup elapsed=$((models_ready - gpu_ready))s"

python /comfyui/main.py --listen 127.0.0.1 --disable-auto-launch \
  --disable-metadata --verbose "${COMFY_LOG_LEVEL:-WARNING}" --log-stdout &
renderer=$!
handler=
echo "$renderer" > /tmp/comfyui.pid
trap 'kill "$renderer" ${handler:+"$handler"} 2>/dev/null || true' EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

# The Runpod SDK starts polling as soon as the handler starts.
for attempt in {1..60}; do
  if ! kill -0 "$renderer" 2>/dev/null; then
    echo 'ComfyUI exited during startup' >&2
    exit 1
  fi
  if timeout 3 python -I -c '
from http.client import HTTPConnection
conn = HTTPConnection("127.0.0.1", 8188, timeout=1)
conn.request("GET", "/system_stats")
raise SystemExit(0 if conn.getresponse().status == 200 else 1)
' 2>/dev/null; then
    echo "Startup ComfyUI elapsed=$((SECONDS - models_ready))s total=$((SECONDS - started))s"
    export UNFINISHED_WORKER_KEY
    python /handler.py &
    handler=$!
    wait -n "$renderer" "$handler"
    exit 0
  fi
  sleep 1
done
echo 'Timed out waiting for ComfyUI' >&2
exit 1
