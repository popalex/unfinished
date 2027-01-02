# Unfinished

A personal web chat for generating and editing images. The first release will run
on a private Docker network and send image jobs to Runpod on demand. For
personal access, an optional Tailscale container will serve the chat over
HTTPS.

**Zero published host ports in every environment.** All services communicate
over Docker networks. The planned production deployment will run Cloudflare
Tunnel in its own Docker container. No service needs a host port, even on
localhost, or an inbound firewall rule.

## Start Next.js

Install GNU Make, Docker with Compose and Buildx, and jq. Run the following
commands from the repository root. Docker supplies Node 26 and pnpm.

| Command                       | Result                                              |
| ----------------------------- | --------------------------------------------------- |
| `make dev`                    | Start Next.js with hot reload in the foreground     |
| `make up-dev`                 | Start the same development server in the background |
| `make up`                     | Build and start the standalone production server    |
| `make status` and `make logs` | Check health or follow the web logs                 |
| `make down`                   | Stop the stack and keep named volumes               |

Both modes share a Compose project. Run one at a time. Development watches
`src/` and `public/`. Restart after changing dependencies or configuration.
A client on the project's web network can open `http://web:3000`.
The app displays sample prints. Run `make runpod-demo` to rehearse generation
and editing offline. The separate [Runpod trial](docs/runpod.md) covers
worker authentication, deployment and the two paid jobs. On first startup
the worker downloads about 12.5 GB of weights to a [persistent volume
at `/models`](docs/runpod.md#persistent-models).
On the builder, run `make build-imagegen` for a local CPU smoke test.
Preview the image tag with `make imagegen-tags` and
[publish the worker](docs/runpod.md#publish-the-worker-image) with `make push-imagegen`.

The [Ollama check](docs/chat-models.md#try-an-edit-request) runs independently.

## Health checks

Run `make status` to see the containers and both HTTP checks. A 200 on
`/api/health/live` means Next.js can answer requests. Compose checks
`/api/health/ready` at startup and every 15 seconds once healthy. It returns
503 if the app cannot read the local owner or write and remove a small file
in both media directories. Check `make logs` for the failing dependency.

The checks run in parallel with a two-second deadline. Concurrent requests
share each check. The server reuses the result for three seconds after the
operation finishes and then retries on the next request. If an operation
stalls, readiness stays at 503 until it finishes and a fresh check passes.

## Local database

On first startup, [the setup script](scripts/database-env.sh) draws 32 bytes
from `/dev/urandom` for each password. It writes the administrator password
(`POSTGRES_PASSWORD`) and web password (`APP_DB_PASSWORD`) as hex strings in
`.env.database` at the project root. This plaintext file has mode `600`.
Make uses these passwords on every startup, even if your shell or `.env`
defines the same variables.

Back up the file securely with the database and restore both together.
Keep it out of Git. Anyone with Docker access can inspect runtime credentials,
so avoid sharing container settings or full Compose output.

PostgreSQL 19 runs on a private Docker network. Once it is healthy, a
one-shot migration container applies the SQL in [drizzle](drizzle), creates
the local owner if needed and grants the web role permission to read the
preference and update only the theme. Next.js waits for migration success.
Check failures with `docker compose logs migrate`. Run `make down` to stop
the stack while keeping the database.

After editing [the schema](src/db/schema.ts), run `make migration`, review the
generated SQL and commit the migration and metadata together. Run
`make test-integration` to exercise first startup, migration failure and
recreation with disposable data. The test saves a theme in Chromium, recreates
the services and opens a fresh browser. It also revokes write permission,
checks the error and restores permission to test **Retry**.

## Private image storage

Docker mounts the project's `media` volume at `/media` in the web container.
Development and production share this volume. On first startup, Docker copies
the three private directories from the image. They belong to the unprivileged
`node` user. Compose sets `MEDIA_ROOT` at runtime.

[MediaStore](src/media/store.ts) assigns each file a random ID. It writes
into `tmp/`, closes the file and renames it into `originals/` or
`thumbnails/` on the same volume. A failed transfer leaves no partial image
in either collection. The server reads files by collection and ID. There
is no upload or download endpoint for this volume yet. The four demo prints
still come from `public/samples/`.

`make down` keeps named volumes. Back up the media volume along with
PostgreSQL and its credentials. Removing the volume deletes the local files.

Run `make test-storage` to save a sample image as the web user, recreate
the stack and compare the bytes. The test hides the local owner, stops
PostgreSQL and removes write access to the thumbnail directory in turn.
It checks both health routes during each failure and after recovery.
`make test-integration` runs this and the database suite. Each gets its
own disposable Compose project.

## Try a follow-up

In Chat, send "Make it night" and then "Add snow" before the first timer
ends. The first message shows seconds remaining. The next shows how long
it will wait. Use Enter to send and Shift+Enter for another line.

The next message uses the previous result by default. Pick a print to start
a separate edit. You can edit or remove waiting messages. An open edit holds
its place until you save or discard the change. Canceling a source pauses
dependent messages until you select a replacement or remove the message.

On desktop, select a print in Chat to see a close-up in the sidebar. On taller phones, the close-up appears below the prints.
Lightbox enlarges the selected print. Palette adds colors and details to the
draft. All three views share one queue. Each demo turn takes eight seconds
and picks an existing cabin print. Reloading clears the conversation, draft
and queue. See the [plan for real estimates](docs/architecture.md#follow-ups-and-time-estimates).

The theme follows your device until you pick light or dark mode. The switch
takes effect immediately. PostgreSQL saves the choice for the local owner,
so other browsers see it on their next page load. If saving fails, the tab
keeps your choice. Select **Retry** to save it without losing your draft.

## Reach the app over Tailscale

The app has no login yet. Restrict access to your own devices in the
Tailscale admin console before connecting the proxy. Enable HTTPS certificates
for the tailnet. Leave Funnel off.

For development, set `DEV_HOST=image-dev.example.ts.net` in your local
`.env`. Replace `example` with your tailnet name. Use the full DNS name
without a scheme or port. Run `make dev` or `make up-dev`. Either command
starts the Tailscale container first, waits up to five minutes for Serve,
then starts Next.js. The proxy uses `image-dev` as its device name. Next.js
uses the full hostname for hot reload.

Run `make setup-tailscale` to configure the proxy on its own. If prompted,
open the private sign-in link in the terminal. Keep the link out of shared
logs. Check the actual DNS name and access policy in the admin console.
A name conflict or manual override can change the address. Run `make status`
and check that only your authorized devices can open the HTTPS address.

Production access with `make up` requires `COMPOSE_PROFILES=tailscale`.
Set `TS_HOSTNAME` to choose its device name. The default is `imagegen`.
Both modes reuse the same identity volume. Run `make down-tailscale` to stop
access immediately. Remove the profile and `DEV_HOST` to keep it off on the
next start. See [.env.example](.env.example).

## Compare the Unfinished marks

Open [the four logo studies](designs/identity/index.html) and select a mark
to compare it in the light and dark headers. The page works offline.

## Try the offline workspace

Open [designs/index.html](designs/index.html) in a browser. Chat opens first.
Use the top bar to switch to Lightbox for a larger preview or Palette to add
colors and details to the prompt. All three views share the same selection and
draft. When a view button has focus, the arrow keys switch views.

Use the sun or moon in the top bar to switch all three views between light
and dark mode. The workspace follows your device until you pick a mode.
Your browser remembers the choice if it allows storage for local files.

Open **All designs** to browse the original ten studies. The demo uses four
sample prints. Reloading resets the draft and selection. Copy the whole
`designs/` folder to use it offline on another machine.

## A planned conversation with the image worker

> Draw four versions of a mountain cabin at sunset.

The chat shows four variations from one image model in a single grid. Each has
its own seed and a stable position, even if the renders finish out of order.

> Take the third one. Make it winter, but keep the red door.

The app sends the third image and the edit instruction to an editing model.
The original stays in the conversation. Select any earlier image to try a
different edit, or paste a photo to start with your own source.

## What goes in the first release

- A minimal chat with conversation history, an image library and a full-size viewer.
- An image model picker with Auto, an aspect ratio control and **1, 2 or 4** outputs.
  One image is the default. One request always uses one image model.
- Conversational edits and a direct mode that sends the exact prompt to the
  image worker. Keep the seed and other advanced controls out of the composer.
- Progress, cancellation and downloads. Keep finished images if a job stops early.

The first release leaves out model comparisons, manual masks and public sign-up.

## Where to start

- [Phase 1 plan](docs/phase-1.md) lays out the first six branches, the private
  Compose stack and the checks for restart, recovery and Tailscale access.
- [Chat models](docs/chat-models.md) explains the choice of Qwen3.5 4B, how to
  try it on the target CPU and when to switch providers.
- [Architecture](docs/architecture.md) covers the Next.js app, storage, Runpod
  workers and the first end-to-end checks. See [private access](docs/architecture.md#private-access)
  for the two local modes and [future production](docs/architecture.md#future-production)
  for the Cloudflare Tunnel and Clerk plan.

## Development checks

Run `make` for the command list. The Make targets build disposable Node 26 tools and use the
locked pnpm dependencies. Leave the host Node installation and default alone.

| Command                          | What it runs                                              |
| -------------------------------- | --------------------------------------------------------- |
| `make check`                     | Prettier, ESLint, TypeScript 6.0.3 and Vitest             |
| `make lint` and `make format`    | Check style or apply Prettier                             |
| `make typecheck` and `make test` | Check types or run Vitest separately                      |
| `make verify`                    | All checks, Docker context, integration and browser tests |

Run `make verify` locally before opening a pull request. The
[review rules](AGENTS.md#pull-requests) require independent review and
the owner's approval before opening one.

GitHub runs two jobs in parallel on pull requests into `main` and after each merge.

- [checks](.github/workflows/ci.yml) builds the tools image, then checks
  formatting, lint, types, unit tests and Docker exclusions in separate steps.
  It also checks the worker Dockerfile, Python code, signatures and offline trial.
- [browser](.github/workflows/e2e.yml) builds the images once each, then runs
  database, storage, gallery and app tests in separate steps.

Keep the branch up to date with `main`, resolve review conversations and
wait for both jobs to pass before merging.

## Browser tests

Run `make test-e2e` to build the images and run both suites. For a single
suite, use `make test-gallery` or `make test-app`. Each builds the images it needs.

To reproduce the individual GitHub Actions steps, run these commands in order.

| Command                 | Step                                                           |
| ----------------------- | -------------------------------------------------------------- |
| `make browser`          | Build Playwright with Chromium                                 |
| `make prepare-postgres` | Pull PostgreSQL for isolated tests                             |
| `make build-migrator`   | Build the database migration image                             |
| `make build-e2e`        | Build the standalone Next.js production image under a test tag |
| `make run-database`     | Verify migration and restart behavior                          |
| `make run-storage`      | Test media persistence and readiness after failures            |
| `make run-gallery`      | Test the offline gallery on desktop and phone Chromium         |
| `make run-app`          | Test the production image in a disposable Compose project      |

The `run-` commands reuse the local images. Rebuild after changing the
application or dependencies. To refresh design thumbnails, run `make previews`
and review the images in `designs/previews/`.

The browser workflow also runs nightly and on demand. Download its Playwright
report from the workflow run within seven days. The app report includes
screenshots of Chat, Lightbox and Palette in both themes on desktop and phone.

## Docker build context

Use the repository root as the build context so Docker reads the root
`.dockerignore`. It excludes pnpm stores and environment files at any depth.
A worker with its own build context needs equivalent exclusions.

Run `make check-context` with Docker Buildx. CI runs this check on pull requests
and pushes to `main`. It builds a temporary directory of dummy files with
`FROM scratch` and inspects what Docker copied. It never sends your working
tree to the builder.

## License

The software uses the [Apache License 2.0](LICENSE).

The bundled fonts use the SIL Open Font License 1.1. See the notices in
[designs/assets](designs/assets) and the notices for [DM Sans](public/dm-sans-license.txt)
and [Fraunces](public/fraunces-license.txt).
