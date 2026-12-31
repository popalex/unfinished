#!/usr/bin/env bash
set -euo pipefail

random_password() {
  od -An -N32 -tx1 /dev/urandom | tr -d '[:space:]'
}

umask 077
file=$1
if [[ ! -e $file ]]; then
  temporary=$(mktemp "${file}.XXXXXX")
  trap 'rm -f -- "$temporary"' EXIT
  printf 'POSTGRES_PASSWORD=%s\nAPP_DB_PASSWORD=%s\n' "$(random_password)" "$(random_password)" >"$temporary"
  ln "$temporary" "$file"
fi
if [[ $(awk 'END {print NR}' "$file") != 2 ]]; then
  echo 'Expected only POSTGRES_PASSWORD and APP_DB_PASSWORD in the database settings file.' >&2
  exit 1
fi
for field in POSTGRES_PASSWORD APP_DB_PASSWORD; do
  if ! grep -Eq "^${field}=[0-9a-f]{64}$" "$file"; then
    echo "Missing or invalid $field in the database settings file." >&2
    exit 1
  fi
done
