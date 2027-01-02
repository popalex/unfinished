#!/usr/bin/env bash
set -euo pipefail

umask 077
directory="$HOME/.config/unfinished"
mkdir -p "$directory"
file="$directory/runpod.json"
if [[ -e $file || -L $file ]]; then
  echo 'Keeping existing Runpod settings.'
  exit 0
fi
temporary=$(mktemp "$directory/.runpod.XXXXXXXX")
trap 'unlink "$temporary"' EXIT
key=$(od -An -N32 -tx1 /dev/urandom | tr -d '[:space:]')
[[ $key =~ ^[0-9a-f]{64}$ ]] || exit 1
printf '{\n  "endpoint": "",\n  "apiKey": "",\n  "workerKey": "%s"\n}\n' "$key" > "$temporary"
ln -T "$temporary" "$file"
echo 'Created a private worker key in ~/.config/unfinished/runpod.json.'
