#!/usr/bin/env bash
set -euo pipefail

mode=${1:-offline}
case "$mode" in
  offline)
    options=(--network none -v "$PWD/public/samples:/work/public/samples:ro")
    ;;
  live)
    if [[ ${CONFIRM:-} != two-paid-jobs || -z ${TRIAL:-} ]]; then
      echo 'Live trial requires CONFIRM=two-paid-jobs and TRIAL.' >&2
      exit 1
    fi
    file="$HOME/.config/unfinished/runpod.json"
    if [[ ! -f $file || -L $file || ! -O $file || $(stat -c %a "$file") != 600 ]]; then
      echo "Run make setup-runpod and keep the settings file at mode 600." >&2
      exit 1
    fi
    exec < "$file"
    options=(--network bridge -i -e TRIAL -e CONFIRM)
    ;;
  *) exit 1 ;;
esac

umask 077
mkdir -p data/runpod
exec docker run --rm --init --pull never --read-only --cap-drop ALL \
  --user "$(id -u):$(id -g)" "${options[@]}" \
  -v "$PWD/scripts/runpod:/work/scripts/runpod:ro" \
  -v "$PWD/src/media:/work/src/media:ro" \
  -v "$PWD/data/runpod:/results" \
  "$2" node scripts/runpod/main.ts "$mode"
