#!/usr/bin/env bash
set -euo pipefail

if [[ ! ${COMPOSE_PROJECT_NAME:-} =~ ^imagegen-e2e-[0-9a-f]{24}$ ||
      ${COMPOSE_FILE:-} != compose.yaml:compose.e2e.yaml ||
      ${COMPOSE_DISABLE_ENV_FILE:-} != 1 ||
      ! -f ${COMPOSE_ENV_FILES:-} ]]; then
  echo 'Run make test-app or make test-integration to create an isolated project.' >&2
  exit 1
fi
