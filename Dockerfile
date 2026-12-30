FROM docker:29.10.2-cli AS docker
FROM node:26.15.1-bookworm-slim AS dependencies
WORKDIR /work
COPY package.json pnpm-lock.yaml ./
RUN npm install -g "$(node -p "require('./package.json').packageManager")" && pnpm install --frozen-lockfile
ENV HOME=/tmp NEXT_TELEMETRY_DISABLED=1 pnpm_config_verify_deps_before_run=false

FROM dependencies AS tools
RUN mkdir -m 1777 node_modules/.vitest-cache
COPY --from=docker /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
RUN apt-get update && apt-get install -y --no-install-recommends jq ca-certificates && rm -r /var/lib/apt/lists/*
USER node

FROM dependencies AS browser
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN pnpm exec playwright install --with-deps --only-shell chromium
USER node
