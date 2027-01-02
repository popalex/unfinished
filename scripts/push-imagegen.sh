#!/usr/bin/env bash
set -euo pipefail

image=${IMAGEGEN_IMAGE:-}
if [[ -z $image && -f .env ]]; then
  image=$(docker compose --env-file .env config --environment | sed -n 's/^IMAGEGEN_IMAGE=//p')
fi
# Docker treats a bare first component as a Docker Hub namespace.
registry=${image%%/*}
label='[a-z0-9]([a-z0-9-]*[a-z0-9])?'
component='[a-z0-9]+(([._]|__|-+)[a-z0-9]+)*'
if [[ $registry != *.* && $registry != *:* && $registry != localhost ]] ||
   [[ ! $image =~ ^$label(\.$label)*(:[0-9]{1,5})?(/$component)+$ ]] ||
   [[ ${#image} -gt 255 ]]; then
  echo 'Set IMAGEGEN_IMAGE to a repository with an explicit registry and no tag, such as ghcr.io/your-user/unfinished-imagegen.' >&2
  exit 1
fi
if [[ $registry == *:* ]]; then
  port=${registry##*:}
  if (( 10#$port < 1 || 10#$port > 65535 )); then
    echo 'Invalid registry port in IMAGEGEN_IMAGE.' >&2
    exit 1
  fi
fi

tag=$(git rev-parse --short=12 HEAD)
changes=$(git status --porcelain -- worker)
if [[ -n $changes ]]; then tag+=-dirty; fi
printf '%s\n' "$image:$tag"
case ${1:-} in
  imagegen-tags) exit 0 ;;
  push-imagegen) ;;
  *) exit 1 ;;
esac

if ! command -v jq >/dev/null; then
  echo 'Install jq on the builder before publishing the worker image.' >&2
  exit 1
fi
metadata=$(mktemp)
trap 'unlink "$metadata"' EXIT
docker buildx build --platform linux/amd64 --tag "$image:$tag" \
  --metadata-file "$metadata" --push worker
if ! digest=$(jq -er '."containerimage.digest" | select(test("^sha256:[0-9a-f]{64}$"))' "$metadata"); then
  echo 'Buildx finished without a usable digest. Check the registry before deploying.' >&2
  exit 1
fi
printf 'Runpod image\n%s@%s\n' "$image" "$digest"
