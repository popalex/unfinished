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

| Mode        | How to reach the app                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| Docker only | A client on the project's web network calls `http://web:3000`.                                           |
| Tailscale   | Enable `COMPOSE_PROFILES=tailscale`. Open `https://imagegen.<tailnet>.ts.net` from an authorized device. |

Use the Phonies pattern with a separate [Tailscale container](https://tailscale.com/kb/1282/docker).
Give it the hostname `imagegen` and its own persistent login volume. Keep the
host's Tailscale configuration and the Phonies login separate. Configure
[Tailscale Serve](https://tailscale.com/kb/1312/serve) to terminate HTTPS on
the container's tailnet address and forward the UI and API to `http://web:3000`.
Restrict access to the owner in the tailnet policy. Leave Funnel disabled.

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

When Compose files exist, run this check for each deployment with its actual
profiles and overrides. It rejects published ports and host networking in
the resolved configuration.

```bash
set -o pipefail
docker compose config --format json | jq -e '
  all(.services[]; ((.ports // []) | length) == 0 and .network_mode != "host")
'
```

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
