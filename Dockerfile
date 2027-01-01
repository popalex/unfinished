ARG NODE_IMAGE=node:26.15.1-bookworm-slim
FROM docker:29.10.2-cli AS docker
FROM ${NODE_IMAGE} AS runtime
RUN install -d -o node -g node -m 0700 /media/originals /media/thumbnails /media/tmp

FROM runtime AS dependencies
WORKDIR /work
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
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

FROM dependencies AS migrator
COPY drizzle ./drizzle
COPY scripts/migrate.ts ./scripts/migrate.ts
COPY src/db ./src/db
USER node
CMD ["node", "scripts/migrate.ts"]

FROM dependencies AS source
COPY next.config.mjs postcss.config.mjs tsconfig.json ./
COPY src ./src
COPY public ./public

FROM source AS development
RUN chown node:node /work tsconfig.json
USER node
CMD ["pnpm", "dev"]

FROM source AS build
RUN pnpm build

FROM runtime AS production
WORKDIR /work
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /work/.next/standalone ./
COPY --from=build --chown=node:node /work/.next/static ./.next/static
COPY --from=build --chown=node:node /work/public ./public
USER node
CMD ["node", "server.js"]
