# Architecture

The web host owns the conversation and the files. A temporary GPU worker can
disappear between edits. Opening a chat or downloading an image should work
with Ollama offline and zero Runpod workers running.

## Services

| Component        | Planned implementation                                                          |
| ---------------- | ------------------------------------------------------------------------------- |
| Web app          | Next.js App Router and Route Handlers, TypeScript, Tailwind CSS and shadcn/ui   |
| Chat             | Server-side adapters for native Ollama and OpenAI-compatible Chat Completions   |
| Persistent state | PostgreSQL with Drizzle ORM, plus a local volume for originals and thumbnails   |
| Background work  | A separate Node.js process using pg-boss with the same PostgreSQL instance      |
| Browser updates  | Server-sent events and a persisted job snapshot for reconnects                  |
| Image inference  | Runpod Serverless queue endpoints, Python handler and private ComfyUI workflows |
| Deployment       | pnpm, Docker Compose on the web host and a versioned worker image in GHCR       |

Next.js and PostgreSQL stay running. The migration container exits after
startup. Tailscale brings the personal setup to three running containers. The job worker and
local Ollama bring it to five. A remote chat provider brings it back to four.
Docker-only access removes one. Cloudflare Tunnel would replace Tailscale in
production. Migration and browser containers exit after their tasks. Runpod
workers run remotely on demand.

Start with one local user record. Scope conversations, assets and jobs to that
owner so a future Clerk identity can map to it.

## Zero published host ports

This rule applies to development, personal use and production. Omit `ports:`
from every Compose service and override, including loopback bindings. Do not
use host networking or open inbound firewall ports. Keep networks, containers
and volumes scoped to this Compose project so Phonies can keep using the same
internal port numbers.

Attach the web app and the selected access container to the web network.
Give the app a second project network for PostgreSQL, Ollama and the job worker.
Use Docker service names such as `db:5432` and `ollama:11434`. The worker
makes outbound HTTPS requests to Runpod, so it needs no inbound webhook.

[Docker bridge networking](https://docs.docker.com/engine/network/drivers/bridge/)
allows the Linux host to reach container IPs directly. The goal is to keep
the host's ports free. The host itself remains trusted.

## Private access

| Mode        | How to reach the app                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------------------- |
| Docker only | A client on the project's web network calls `http://web:3000`.                                              |
| Tailscale   | Set `DEV_HOST` to the tailnet DNS name for development. Enable `COMPOSE_PROFILES=tailscale` for production. |

Use the Phonies pattern with a separate [Tailscale container](https://tailscale.com/kb/1282/docker).
Use the device label from `DEV_HOST` for development and `TS_HOSTNAME` for production. Preserve the login volume. Keep the
host's Tailscale configuration and the Phonies login separate. Configure
[Tailscale Serve](https://tailscale.com/kb/1312/serve) to terminate HTTPS on
the container's tailnet address and forward the UI and API to `http://web:3000`.
Restrict access to the owner in the tailnet policy. Leave Funnel disabled.

Use the official image's [Docker configuration parameters](https://tailscale.com/docs/features/containers/docker/docker-params).
Keep Serve settings in `tailscale/serve.json` and mount its parent directory
read-only at `/config`. Point `TS_SERVE_CONFIG` at `/config/serve.json`.
Use Compose for lifecycle operations and the admin console for access
policy. Do not invoke the Tailscale CLI on the host or inside a container.

Skip Caddy. Phonies routes `/api/*` to a separate backend. Here, Next.js
handles both pages and Route Handlers on one port. Tailscale Serve is the
only reverse proxy in Tailscale mode. Check that chat replies and job updates
stream through it as they arrive.

If the profile is disabled after use, stop the existing Tailscale container
to take the app off the tailnet.

## Future production

Run `cloudflared` as a Docker Compose service on the web network. Set the
[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/)
origin to `http://web:3000`. The container opens outbound connections to
Cloudflare and forwards requests over Docker DNS. Leave host ports 80, 443
and 3000 untouched. Production needs no Tailscale container or Caddy.

Before making the app public, use [Clerk](https://clerk.com/docs/reference/nextjs/clerk-middleware)
for sign-in and explicitly protect private pages, API routes, file downloads
and event streams. Check ownership on every request. Defer the tunnel and
authentication setup until a public deployment is planned.

## Verify the port policy

The Make startup commands check every profile and reject published ports
and host networking. Run `make check-ports` for the base configuration or
`make check-ports COMPOSE_FILE=compose.yaml:compose.dev.yaml` for development.

After startup, check `docker compose ps` for host mappings. A bare
`3000/tcp` is internal. A mapping like `127.0.0.1:3000->3000/tcp` fails the
policy. Other projects may already be listening on those host ports.

## One message, one image job

1. The browser sends the message, any selected source images, the output count
   and the image settings. Assign a request ID so resubmitting the same message
   after a disconnect finds the existing job.
2. In chat mode, the [chat provider](chat-models.md) can reply in text or request
   a generation or edit. In direct mode the server uses the prompt verbatim.
   Explicit selections take precedence. Ask for clarification if a reference
   could point to more than one image.
3. Next.js checks ownership of the source images and validates the tool
   arguments, model capabilities and count. Pin the source IDs and reserve
   numbered result slots before queueing work. Save the original message and
   the actual render prompt separately.
4. The Node.js worker submits one Runpod job for the group and records the
   remote job ID. Use a single workflow and a distinct seed per slot. Render
   sequentially when a batch would exceed GPU memory.
5. A [streaming handler](https://docs.runpod.io/serverless/workers/handlers/overview)
   yields each finished image. The Node.js worker reads the Runpod `/stream`
   endpoint and saves the file locally before marking its slot ready. Use the
   job ID and slot number to detect duplicate results.
6. On cancellation, stop scheduling remaining slots and request cancellation
   upstream. Keep completed files. On reconnect, reload saved state before
   resuming updates. Check an existing remote job before retrying a submission
   that might already have incurred a charge.

For each result, retain the source image IDs, effective prompt, seed, dimensions,
model revision and workflow version. An edit creates a new asset. The source
stays available for another edit.

## Follow-ups and time estimates

The browser preview uses four sample prints and eight seconds per turn.
Reloading clears it. It demonstrates how the composer stays available during
a render. A follow-up can name a prior print or wait for a particular result.
Editing holds the message's place. If its source disappears, pause and ask
the user to pick a replacement. Preserve the prompt.

For real jobs, acknowledge a send immediately and show local validation errors
beside the draft. Distinguish sending from acceptance by the server. Persist
the ordered turns and dependencies per conversation. Claim one turn at a time
and reject edits to a claimed turn. If that race occurs, offer to send the
user's changes as a new follow-up. A failed send keeps the text and request ID.

Show the current stage, elapsed time and a likely finish range. Estimate queue
wait, worker startup, rendering and saving separately. Use recent median and
90th percentile timings for similar model versions, sizes and output counts.
Separate cold starts from warm runs. Recalculate on progress events. Show the
wait until each queued turn can start. When history is sparse, report elapsed
time and the last confirmed stage. If the estimate expires, say which stage
is taking longer and when the worker last responded. Never leave a countdown
at zero. Reconnect from the persisted snapshot before resuming the event stream.

## Runpod plan

Start with a [queue endpoint](https://docs.runpod.io/serverless/endpoints/endpoint-configurations)
on a 24 GB GPU. Try zero active workers, one maximum worker and a 60-second
idle timeout. Measure the first image after a cold start and the next edit.
[Runpod bills for startup and idle time](https://docs.runpod.io/serverless/pricing)
while the worker runs. Tune the timeout using actual pauses between edits.

| Candidate                                                                   | Use                                  | First GPU trial                    |
| --------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------- |
| [FLUX.2 Klein 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) | Generation and edits with references | 24 GB                              |
| [Z-Image Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo)            | Fast text-to-image requests          | 24 GB                              |
| [Qwen Image Edit 2511](https://huggingface.co/Qwen/Qwen-Image-Edit-2511)    | More complex edits                   | 48 GB with quantization, if needed |

These are test targets. Measure peak memory for the chosen weights, resolution
and reference count before enabling a workflow. Start with Klein so one
deployment can exercise both generation and editing. Keep the model registry
in the repository with supported operations, workflow versions and endpoint
settings. Store credentials separately on the server.

The GPU worker receives the render prompt and required references only. It
cannot fetch images from a private web host by default. For the first trial,
send small references in the request and verify payload limits in both
directions. For larger transfers, use temporary objects with short-lived
signed URLs. Keep the permanent library on the web host.

## First end-to-end checks

1. Use a fake worker locally. Request four images, finish them out of order,
   refresh, then edit number three. Verify that the edit uses the correct
   source and all four originals remain available.
2. Cancel after two results. Reopen the chat and check that both files still
   download. Repeat a submission with the same request ID and check the job count.
3. Exercise the same conversation with each chat adapter. Disconnect the chosen
   provider and verify that the app never silently sends a turn elsewhere.
4. On Runpod, run a single generation followed by an edit. Verify a four-image
   job, progress delivery, cancellation and recovery after the worker scales
   down. Record the billed time before choosing the idle timeout.

## Implementation review

### Objects and dependencies

- Keep decisions about sources, seeds and job transitions independent of
  React, SQL and provider SDKs. Test them with plain values.
- Use small interfaces where implementations vary. A fake renderer and a
  Runpod renderer should accept the same validated job. Inject the renderer
  into the worker and test both against the same examples.
- Use a class when it owns state or manages a resource. Prefer composition
  to a shared base class. A calculation that only needs its arguments can
  stay a function.

### Next.js and React

- Start with [Server Components](https://nextjs.org/docs/app/getting-started/server-and-client-components).
  Keep database access and provider credentials in server-only modules.
  Pass the composer and viewer just the data they display.
- Resolve the owner on the server. [Check access near the data](https://nextjs.org/docs/app/guides/authentication)
  and test access with another owner's asset ID. Validate incoming requests
  and model tool calls before writing files or queuing work.
- Submit a job in the user event handler. Derive progress from the saved job
  and key results by stable slot ID. Use [effects](https://react.dev/learn/you-might-not-need-an-effect)
  to subscribe to updates and close the old stream when a chat changes.
- Run the Next.js lint rules and production build. Exercise the full browser
  flow in Playwright, including keyboard use, a narrow screen, refresh and
  cancellation. Wait for visible state changes. Use an isolated Compose
  project for the app tests and leave all host ports unpublished.

### Image worker and Docker

- Keep the [Runpod handler](https://docs.runpod.io/serverless/workers/handler-functions)
  small. Validate input sizes, image dimensions, model choice and slot IDs
  before inference. Load weights once per worker. Give each job a separate
  temporary directory and clean it up on success, error and cancellation.
- Test malformed inputs, duplicate results and interrupted jobs without a
  GPU. Run Python lint, type checks and tests with the worker change. Verify
  the actual model and workflow on the target GPU before enabling them.
- Follow the [Docker build guide](https://docs.docker.com/build/building/best-practices/).
  Pin dependencies, exclude credentials and local data from the build context,
  and use an unprivileged runtime user where the GPU runtime permits it.
  Build and smoke-test each changed image. Check the resolved Compose files
  and inspect running containers for host port mappings.
