# Phase 1 version check

Checked on 2026-12-30. This is a snapshot for the [Phase 1 plan](phase-1.md).
The lockfile and package pins are unchanged. Recheck the proposed versions
when adding each dependency.

## Current project

The local versions come from `pnpm list --depth 0` under `nvm use`. The
upstream column uses the npm registry's `latest` tags and the
[Node release index](https://nodejs.org/dist/index.json).

| Tool                                                                        | Local or locked | Upstream    | Recommendation                                              |
| --------------------------------------------------------------------------- | --------------- | ----------- | ----------------------------------------------------------- |
| [Node.js](https://nodejs.org/en/blog/release/v26.15.1)                      | 26.10.0         | 26.15.1 LTS | Keep major 26. Use the current patch for containers and CI. |
| [pnpm](https://github.com/pnpm/pnpm/releases/latest)                        | 12.15.0         | 12.31.0     | Keep the Phonies pin until a separate lockfile update.      |
| [npm](https://registry.npmjs.org/npm/latest)                                | 11.19.1         | 12.2.3      | Use the copy bundled with Node to bootstrap pnpm.           |
| [TypeScript](https://registry.npmjs.org/typescript/latest)                  | 6.0.3           | 7.1.2       | Keep 6.0.3 for lint compatibility.                          |
| [@playwright/test](https://github.com/microsoft/playwright/releases/latest) | 1.65.2          | 1.66.1      | Upgrade the runner and browser together.                    |
| [@types/node](https://registry.npmjs.org/@types/node/latest)                | 26.6.12         | 26.6.12     | Current                                                     |
| [eslint](https://registry.npmjs.org/eslint/latest)                          | 10.17.0         | 10.17.0     | Current                                                     |
| [@eslint/js](https://registry.npmjs.org/@eslint/js/latest)                  | 10.0.1          | 10.0.1      | Current                                                     |
| [typescript-eslint](https://registry.npmjs.org/typescript-eslint/latest)    | 8.79.0          | 8.79.0      | Current                                                     |
| [globals](https://registry.npmjs.org/globals/latest)                        | 17.15.1         | 17.15.1     | Current                                                     |
| [Prettier](https://registry.npmjs.org/prettier/latest)                      | 3.10.3          | 3.10.3      | Current                                                     |
| [Vitest](https://registry.npmjs.org/vitest/latest)                          | 5.1.2           | 5.1.2       | Current                                                     |

Seven of nine direct packages match the latest tags. Of the 152 transitive
lockfile entries, 34 differ. Their parent packages control the compatible
versions. Update the parents and inspect the resulting lockfile diff before
considering overrides. The 16 package manager entries belong to pnpm.
Some platform packages have older `latest` tags, so use the versions selected
by [@pnpm/exe](https://registry.npmjs.org/@pnpm/exe/latest).

The offline studies bundle Fontsource Latin files. The source packages for
DM Sans, Space Grotesk, Caveat and Barlow Condensed were current at 6.0.2.
Fraunces was current at 6.0.3.

## Proposed packages

These are candidates for the web app. Add them when a feature uses them.
The [Next.js ESLint guide](https://nextjs.org/docs/app/api-reference/config/eslint)
covers using the plugin directly with an existing configuration.

| Purpose                  | Current npm releases                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App Router               | `next` 16.5.3, `react` and `react-dom` 19.3.1                                                                                                            |
| React types              | `@types/react` 19.3.4, `@types/react-dom` 19.3.0                                                                                                         |
| Lint                     | `@next/eslint-plugin-next` 16.5.3, `eslint-plugin-react-hooks` 7.1.1                                                                                     |
| Styles                   | `tailwindcss` and `@tailwindcss/postcss` 4.3.5, `postcss` 8.5.35                                                                                         |
| Runtime validation       | `zod` 4.6.7, `server-only` 0.0.1                                                                                                                         |
| Database                 | `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11, `pg` and `@types/pg` 8.23.1                                                                                 |
| Optional UI tools        | `shadcn` 4.24.1, `@axe-core/playwright` 4.14.1                                                                                                           |
| Optional component tests | `@testing-library/react` 16.3.3, `@testing-library/dom` 10.4.2, `@testing-library/jest-dom` 8.0.0, `@testing-library/user-event` 14.6.15, `jsdom` 31.3.0 |
| Phase 3 queue            | `pg-boss` 12.43.0                                                                                                                                        |

### Compatibility trials

Four temporary manifests used pnpm 12.15.0 with
`pnpm install --lockfile-only --strict-peer-dependencies --ignore-scripts`.
They included the web and database candidates, the existing development tools
and Playwright 1.66.1. The optional packages and queue were outside the trials.
These checks resolve package metadata. The first implementation branch still
needs to build the app and run the actual lint rules.

| Combination                                                        | Result                                                                                         |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| TypeScript 6.0.3, ESLint 10.17.0, direct Next.js and Hooks plugins | Passed. Start here and enable both rule sets explicitly.                                       |
| Same plugins with TypeScript 7.1.2                                 | Failed. typescript-eslint 8.79.0 requires TypeScript below 6.1.                                |
| TypeScript 6.0.3, ESLint 10.17.0, eslint-config-next 16.5.3        | Failed. The import, JSX accessibility and React plugins declare support only through ESLint 9. |
| Full Next.js preset with ESLint and @eslint/js 9.39.5              | Resolved, but npm marks this ESLint version deprecated.                                        |

The full preset also caps TypeScript below 6.1. Keep the existing type-aware
rules and track the missing accessibility and import checks when using the
direct plugins. Drizzle Kit brings two deprecated development dependencies,
`@esbuild-kit/esm-loader` 2.6.5 and `@esbuild-kit/core-utils` 3.3.2.
Keep migration tooling outside the web runtime.

## Container tags

Checked each tag against its registry without starting the planned stack.

| Service         | Verified tag                                 | Notes                                                                                                                                                                                                                                             |
| --------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web             | `node:26.15.1-bookworm-slim`                 | Use Node 26 for both build and runtime.                                                                                                                                                                                                           |
| Database        | `postgres:19.0-alpine`                       | [PostgreSQL 19.0](https://www.postgresql.org/support/versioning/) uses a [volume at /var/lib/postgresql](https://github.com/docker-library/docs/blob/master/postgres/README.md#pgdata). The image sets PGDATA to `/var/lib/postgresql/19/docker`. |
| Browser         | `mcr.microsoft.com/playwright:v1.65.2-noble` | Matches the current lock. With 1.66.1 use `mcr.microsoft.com/playwright:v1.66.1-noble`.                                                                                                                                                           |
| Personal access | `tailscale/tailscale:v1.106.6`               | Matches Phonies. The [1.106.7 release](https://tailscale.com/changelog) addressed Android. Docker Hub had no matching 1.106.7 image.                                                                                                              |

The [Playwright Docker guide](https://playwright.dev/docs/docker) calls for
matching package and image versions. Chromium changes from 159.0.8154.6
to 161.0.8219.4 with that update. Verify the browser suite and review gallery
screenshots before merging it.

At check time the [Tailscale Docker tags](https://hub.docker.com/r/tailscale/tailscale/tags)
`stable` and `latest` both pointed to 1.104.7. Use the explicit container tag
and recheck the published tags before deployment.

## Development host and CI

These are upstream comparisons. The host can keep its distribution packages
while the project tests the specific behavior it needs.

| Tool                                                                                                               | Local  | Upstream     |
| ------------------------------------------------------------------------------------------------------------------ | ------ | ------------ |
| [Docker Engine](https://docs.docker.com/engine/release-notes/29/) and [client](https://github.com/docker/cli/tags) | 29.1.3 | 29.10.2      |
| [Docker Compose](https://github.com/docker/compose/releases/latest)                                                | 2.40.3 | 5.8.1        |
| [Docker Buildx](https://github.com/docker/buildx/releases/latest)                                                  | 0.30.1 | 0.39.1       |
| [jq](https://github.com/jqlang/jq/releases/latest)                                                                 | 1.7    | 1.8.2        |
| [Git](https://git-scm.com/)                                                                                        | 2.43.0 | 2.98.0       |
| [Bash](https://ftp.gnu.org/gnu/bash/bash-5.3-patches/)                                                             | 5.2.21 | 5.3 patch 20 |
| [nvm](https://github.com/nvm-sh/nvm/releases/latest)                                                               | 0.39.0 | 0.42.0       |

Both workflows use current major tags. The latest published releases are
[checkout 7.0.1](https://github.com/actions/checkout/releases/latest),
[setup-node 7.2.0](https://github.com/actions/setup-node/releases/latest),
[pnpm action-setup 6.1.1](https://github.com/pnpm/action-setup/releases/latest)
and [upload-artifact 7.0.2](https://github.com/actions/upload-artifact/releases/latest).
