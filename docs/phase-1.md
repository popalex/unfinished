# Phase 1. Run the app privately

The [README](../README.md) covers the running Next.js server, browser checks
and optional access container. This plan tracks the remaining work, including
database persistence, recovery and live tailnet verification.

The first useful test is a cold start on an empty machine with Docker. Open
the app, change the theme, recreate the containers and see the same preference
in a fresh browser. Verify that a file survives the same restart. Repeat the
browser visit over HTTPS from an authorized Tailscale device.

Use the theme as the first saved setting. A single browser test can then
exercise Next.js, server validation and PostgreSQL. A fresh browser rules
out a false pass from the demo's local storage.

## Scope

Build the Chat page with an appearance control, a private Compose stack,
one local owner, persistent storage, health checks and browser tests.
Keep the ten offline studies available as design references.

The browser already previews Chat, Lightbox, Palette and a queue of sample
edits. Phase 2 will add persistent drafts, uploads and an image library.
Phase 3 will move the queue to pg-boss and add a worker and progress events.
Leave Ollama, Runpod, Cloudflare and Clerk
out of Phase 1. A clean install must work without any provider credentials.

## Runtime layout

| Service     | Networks         | Responsibility                                                 | Persistent data   |
| ----------- | ---------------- | -------------------------------------------------------------- | ----------------- |
| `web`       | `web`, `backend` | Serve Next.js at `http://web:3000`                             | `media`           |
| `db`        | `backend`        | Serve PostgreSQL at `db:5432`                                  | `postgres`        |
| `migrate`   | `backend`        | Apply committed migrations and seed the local owner, then exit | None              |
| `tailscale` | `web`            | Optional HTTPS access for the owner                            | `tailscale-state` |
| `browser`   | `web`            | Run Playwright in the isolated test project                    | Test reports only |

Keep every network and volume scoped to the Compose project. Omit published
ports, host networking, fixed container names and shared external volumes.
Only the app and migration process need database credentials. Give the
browser the internal web URL. Keep the Tailscale identity in its own service.

Use the existing root package, Node 26 and pnpm 12.15.0. Add one Next.js app
under `src/`. Keep the existing scripts, tests and lockfile. Introduce a
workspace split only when a second package needs its own build or dependencies.

See the [version check](versions.md) for verified container tags, lint
compatibility and the database volume layout.

## Proposed developer commands

These commands describe the interface to build. Keep the existing offline
demo usable by opening its HTML file directly.

| Command                 | Expected result                                                             |
| ----------------------- | --------------------------------------------------------------------------- |
| `make dev`              | Start the private development stack with hot reload                         |
| `make up`               | Build and start the private runtime, wait for readiness and report failures |
| `make status`           | Show service state and query both health routes inside Docker               |
| `make down`             | Stop the stack and preserve all named volumes                               |
| `make test-integration` | Run migration, file and recovery tests on disposable data                   |
| `make test-e2e`         | Run the offline studies and the application browser suite                   |

Run the port check against the same files and profiles each startup command
will use. Both local startup modes should use the same persistent project
and run one at a time. E2E and integration tests must use separate projects.

## Work in merge order

Start each branch from the previous result on `main`. Keep tests and
documentation with the behavior they cover. Each branch should leave a
runnable project. The acceptance checks below are cumulative.

### 1. Next.js and the first page

Branch `feat/nextjs-foundation`

- Add the App Router, React, Tailwind and the Next.js and React Hooks lint plugins. Extend the
  existing TypeScript checks to include application code and generated route
  types. Preserve checks for scripts, Vitest and Playwright.
- Render the Chat page at `/` as a Server Component. The interactive studio
  shares the draft, sample queue and appearance across views. Label the
  preview so users know each turn returns an existing print.
- Add a small, uncached `GET /api/health/live` handler. Keep environment
  parsing in a server-only module. Validate each service's required settings
  at startup. The production build must work without database access or secrets.
- Build a non-root runtime from the repository root using a frozen install
  and [Next.js standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output).
  Include static assets and any public files. Leave the offline studies,
  development tools and local settings out of the runtime.

**Accept when** a clean install passes `make check` and `make build`, the
image builds, and a disposable container on a private bridge returns the
page, its stylesheet and a live response. Check that the runtime starts as
an unprivileged user. Keep the existing offline browser tests green.

### 2. Private Compose and a browser inside Docker

Branch `feat/private-compose`

- Add `compose.yaml` for the built web image and `compose.dev.yaml` for
  hot reload. Mount source directories in development. Keep container
  dependencies and Next.js build output separate from host files. Reconcile
  dependencies when the lockfile changes. Check the planned Tailscale
  target against the [access plan](#6-optional-personal-access) before
  settling the network layout.
- Add `compose.e2e.yaml` with a browser runner that matches the locked
  Playwright version. Launch Chromium on the web network. The browser should
  navigate to `http://web:3000` without host port forwarding.
- Split browser commands into the existing offline gallery suite and the
  new app suite. Scope offline mode to the gallery. Make `make test-e2e`
  run both locally and on GitHub for pull requests, merges, nightly runs and manual runs.
- Extend `make check-ports` coverage to the real base, development and test
  file combinations. Retain the negative fixtures for loopback, dynamic
  ports and host networking. Inspect running containers for actual bindings.

**Accept when** desktop and phone Chromium load the built app and its CSS.
A development source change appears without an image rebuild. Development
and E2E can run together, with no published ports or shared project data.
Run `make check-context` against the root exclusion rules.

### 3. PostgreSQL and one saved preference

Branch `feat/local-owner`

- Start with `postgres:19.0-alpine` and mount `postgres` at `/var/lib/postgresql`.
  Add Drizzle schema definitions in `src/db/` and commit the generated SQL.
  Review every migration. Use a one-shot migrator with its own image target
  so the web runtime does not need the migration CLI.
- Start `db`, wait for its health check, run `migrate`, then start `web` on
  successful completion. Use [Compose dependency conditions](https://docs.docker.com/compose/how-tos/startup-order/).
  Seed the owner by a unique local key. Repeated startup must preserve the
  owner ID and preferences.
- Store an ID, unique local key, creation time and theme choice on the
  owner. Allow `system`, `light` and `dark`, with `system` as the default.
  Add conversation, asset and job tables when their features arrive.
- Resolve the owner on the server. Load the preference with the page and
  save changes through a validated Server Action. Keep the interactive
  control small. Reject invalid values, ignore client claims of identity
  and show a retry option if a write fails.
- Document development settings in `.env.example`. Pass database settings
  only at runtime. Check that invalid configuration names the missing field
  without printing its value or a connection string. Use `DATABASE_URL`
  for server connections and `MEDIA_ROOT` for the absolute storage path.
  Keep both out of browser configuration.

**Accept when** migrations work on an empty volume, a second run makes no
duplicates and a failed migration blocks web startup. Change the theme,
recreate the services with the same volumes, and check it in a new browser
context. Test invalid input, a failed save and recovery against real PostgreSQL.

### 4. File storage and readiness

Branch `feat/media-storage`

- Mount `media` at a fixed path outside the public directory. Initialize
  ownership for the runtime user on a fresh volume. Keep originals,
  thumbnails and temporary files separate on the same filesystem.
- Add a server-side storage module that uses generated file IDs, rejects
  invalid paths and finishes a write by renaming a temporary file. Clean
  up incomplete writes on failure. Keep public file routes and uploads
  for Phase 2.
- Add `GET /api/health/ready` and use it for the web health check. Query
  the migrated owner row with a short timeout. Verify storage with a small
  write and delete probe on startup and at bounded intervals. Cache the
  latest result briefly so repeated HTTP requests cannot flood the disk.
  Recheck after a failure.
- Return only a small status object from each health handler. Log the
  failing dependency on the server. Exclude credentials, host paths and
  user content from responses.

| Condition                    | Live           | Ready          | Expected behavior                                         |
| ---------------------------- | -------------- | -------------- | --------------------------------------------------------- |
| Dependencies available       | 200            | 200            | Page loads and preferences save                           |
| Database stops after startup | 200            | 503            | Readiness recovers when the database returns              |
| Storage becomes read-only    | 200            | 503            | Next probe detects the failure and later detects recovery |
| Initial migration fails      | No web process | No web process | Inspect migration logs, correct the cause and retry       |

**Accept when** an integration test writes a small fixture through the
storage module, recreates the containers and reads identical bytes. Test
path rejection, an interrupted write and an unwritable volume. Run these
tests as the web user. Keep diagnostic file operations out of the public API.

### 5. Restart, failure and isolation tests

Branch `test/phase-one-stack`

- Give each run its own Compose project name, explicit file list and temporary
  settings. Prevent inherited profiles, developer credentials or a local
  `.env` from enabling Tailscale or selecting development data.
- Start from empty test volumes. Wait for readiness with a deadline. Use
  a fresh browser context after recreation. Run database and storage
  failures sequentially so they cannot interrupt the normal browser tests.
- On failure, collect sanitized service diagnostics and Playwright traces
  before cleanup. Remove only the test project's containers, networks and
  volumes, including after an interrupted run. Verify the project identity
  before destructive cleanup. Preserve the development stack.
- Add the production build, resolved Compose checks and a short database and
  storage integration run to PR and main CI. Run the full browser suite locally
  before opening a pull request and on GitHub before and after each merge.

**Accept when** the suite passes twice from a clean start and a deliberately
failed test still leaves useful diagnostics and no test volumes. Verify an
existing development preference and file are unchanged after both runs.

### 6. Optional personal access

Branch `feat/tailscale-access`

- Add a dedicated `tailscale/tailscale:v1.106.6` service under the optional
  `tailscale` profile. Use the container's built-in startup process. Keep the
  host's installation and the Phonies container untouched. Setup, operation
  and tests must work without running Tailscale CLI commands anywhere.
- Set `TS_HOSTNAME` from the device label, `TS_AUTH_ONCE=true` and
  `TS_STATE_DIR=/var/lib/tailscale`. Mount a project-specific named volume
  there. Supply first-login credentials only to the access service at
  runtime. Use the Tailscale admin console to confirm the node and restrict
  HTTPS access to the owner.
- Mount the repository's `tailscale/` directory read-only at `/config`.
  Set `TS_SERVE_CONFIG=/config/serve.json`. Mount the whole directory so
  the container can detect changes. See the [Docker configuration parameters](https://tailscale.com/docs/features/containers/docker/docker-params).
- Route HTTPS on the container's tailnet address to `http://web:3000`
  through Docker DNS, following the [Serve configuration](architecture.md#private-access).
  Test the pinned image with an actual browser. Keep Funnel off and all host
  ports unpublished. Check Compose health, container logs and the admin
  console if forwarding fails.
- Check every Compose combination with the profile on and off. Keep login
  state and credentials out of CI. Document how to stop the access container
  when disabling the profile.

**Accept when** the owner can load the page and save a preference over HTTPS,
a second unauthorized identity cannot reach it, and restart preserves the
Tailscale identity. Stop the access container and confirm the private Docker
client can still reach the app. Record any missing live access check as pending.

## Phase 1 handoff

The implementation should leave a short runbook in the README. Include
setup from a fresh clone, development with hot reload, starting the built
image, running migrations, checking health from inside Docker, enabling
private access and stopping the stack without deleting data.

Record two results separately.

- **Local stack** passes the build, persistence, recovery, isolation and
  browser checks with zero published ports and no AI credentials.
- **Personal access** passes the live allow and deny checks on the target
  tailnet. A passing Compose configuration alone leaves this result pending.

Follow the [pull request rules](../AGENTS.md#pull-requests) and
[architecture review](architecture.md#implementation-review) for each branch.
Keep the saved theme and owner when adding persistent drafts in Phase 2.
