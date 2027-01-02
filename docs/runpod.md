# Runpod trial

The trial asks one question. Can a single on-demand worker draw a cabin,
then edit the same image while preserving the red door? Keep the chat and
all user files out of this experiment.

## Worker image

[The worker Dockerfile](../worker/Dockerfile) verifies the source archives for
[ComfyUI 0.34.0](https://github.com/Comfy-Org/ComfyUI/tree/v0.34.0) and the
[Runpod handler 5.10.0](https://github.com/runpod-workers/worker-comfyui/tree/5.10.0).
Both run in one Python 3.12 environment. The PyTorch 2.11.0 wheels supply
CUDA 13.0 libraries. Use a GPU host with a
[compatible NVIDIA driver](https://docs.nvidia.com/deploy/cuda-compatibility/latest/minor-version-compatibility.html)
from branch 580 or newer. The image
contains no model weights, SSH server or ComfyUI Manager.

Run `make check-worker` for Docker's static checks. Run `make build-imagegen`
on the builder for a local build tagged `unfinished-imagegen:local`. The
build starts ComfyUI on the CPU without network access and checks the
generation and edit graphs with temporary placeholder files. Only a live
GPU trial can verify model loading, rendering and peak memory.

When changing dependencies, edit [requirements.in](../worker/requirements.in)
or the pinned ComfyUI source, run `make lock-imagegen` and review the
[lockfile](../worker/requirements.lock). The resolver runs in Docker. The
build rejects a lockfile whose input checksums have changed.
The build checks that PyTorch reports CUDA 13.0. The worker runs a small
CUDA operation on the assigned GPU before reading the model cache.

[The workflow](../worker/klein.py) uses the distilled
[FLUX.2 Klein 4B graph](https://docs.comfy.org/tutorials/flux/flux-2-klein)
with four Euler steps, guidance 1 and one 1024 × 1024 output. An edit
encodes the first PNG as a reference for both conditioning branches.
The client accepts one inline PNG, decodes it and removes metadata.
It ignores remote filenames and rejects URLs.

Use a Linux amd64 builder. Review the model terms in the
[download list](../worker/prepare_models.py) before deployment. Keep the image
and endpoint private. The worker builds the graph and rejects client-supplied
nodes, model names and batch sizes. Use only the trial prompts and keep
private photos off this worker.

One Serverless GPU container runs the Python handler and ComfyUI together.
Startup allows 60 seconds for a CUDA operation before downloading any
weights. After model setup, the worker waits for ComfyUI to answer on
loopback before it starts polling the queue. The worker exits if either
process stops.
The handler gives each job a temporary input and output directory. It removes
both when the handler returns or raises an exception. Keep these directories
on ephemeral storage. A hard shutdown can skip cleanup.

## Persistent models

Attach a dedicated, writable [Runpod volume](https://docs.runpod.io/serverless/storage/overview)
with 30 GB for the trial. Two complete sets of weights fit with about 5 GB
to spare. The first start needs outbound HTTPS to Hugging Face and its
download hosts. The worker handles setup on every start.

- On Serverless, Runpod mounts the volume at `/runpod-volume`. The worker
  links `/models` to `/runpod-volume/models`.
- With a direct volume mount at `/models`, the worker uses it as is.
  The worker rejects plain directories and memory mounts. Check the
  storage settings in Runpod to confirm that the volume survives scale-down.
  The mount table alone cannot guarantee retention.

Give the worker a 20 GB container disk with at least 13.53 GB free at
startup. The three models use 12.45 GB and the worker reserves another
1 GiB for temporary files. This space is separate from the persistent volume.

Before ComfyUI starts, [the startup script](../worker/prepare_models.py)
copies each file from `/models/unfinished/` to the container disk. It
reads up to three cached files in parallel, checking the size and computing
SHA-256 during the copy. Only a verified file gets its final name under
`/comfyui/models/`. ComfyUI can then load
weights from local storage. Each `Ready` line reports the source and duration.

If a local copy survives a restart, the worker verifies it before reuse.
If the volume lacks a valid copy and the local check fails, the worker
downloads the pinned revision to the volume, one model at a time.
A failed check on the new download stops startup.
The worker removes incomplete local copies and damaged local weights
before checking free space. If a local write fails after a download,
the next worker can verify the completed volume file and retry the copy.

Each download gets a unique filename under its checksum. This avoids
overwriting a file another worker uses, even on [Global Volumes](https://docs.runpod.io/storage/globalvolume/overview)
without file locks or atomic rename. Keep the worker limit at one to avoid
duplicate downloads. A hard shutdown can leave partial files. The worker
skips them. To clear the cache, stop the endpoint before removing
`models/unfinished/` on the Serverless volume.

[Runpod bills worker startup time](https://docs.runpod.io/serverless/pricing).
The first download totals about 12.5 GB and can outlast the ten-minute job
lifetime. To fill the cache before a timed trial, temporarily set one active
worker and watch for all three `Ready` messages in the logs. Model setup
has a ten-minute deadline per worker start. Return the active count to
zero even if setup fails, since Runpod can start another billable worker.

### Hugging Face access

The current FLUX.2 Klein 4B trial uses public files. Leave `HF_TOKEN` unset
for anonymous downloads. For authenticated downloads, configure the worker
template in Runpod.

1. For a [gated model](https://huggingface.co/docs/hub/models-gated), sign in
   to Hugging Face and request access on its model page.
2. Create a [fine-grained token](https://huggingface.co/settings/tokens)
   with read access to the required repositories.
3. Store the token in [Runpod Secrets](https://docs.runpod.io/pods/templates/secrets)
   as `hf_token`. Map it in the template's environment variables alongside
   the worker signing key.

| Variable                | Value in the Runpod template                |
| ----------------------- | ------------------------------------------- |
| `HF_TOKEN`              | `{{ RUNPOD_SECRET_hf_token }}`              |
| `UNFINISHED_WORKER_KEY` | `{{ RUNPOD_SECRET_unfinished_worker_key }}` |

Use separate secrets for the two variables. Keep the token out of the web
host's `.env`, the Docker build and job payloads. The downloader sends it
only on the initial HTTPS request to `huggingface.co`. The startup script
unsets it before launching ComfyUI and the handler. Setting a token leaves
the model selection unchanged.

## Job limits

The [client](../scripts/runpod/client.ts) submits each job once through
[Runpod's queue API](https://docs.runpod.io/serverless/endpoints/send-requests).
It caps requests and responses at 9 MB each. It allows five minutes of
execution within a ten-minute job lifetime. Each HTTP call has a 15-second
timeout. Polls start half a second apart and slow to one every five seconds.

Before the first poll, the client saves the accepted job ID in
`generate.job` or `edit.job` in the trial directory. Use that ID to check
or cancel the job in the console if the runner stops.

If submission times out, check the Runpod queue before starting another
trial. The previous job might still be running. When the client knows the
job ID it asks Runpod to cancel on interruption or polling failure.
Check the job in the console if Runpod does not confirm cancellation.

## Job authentication

The public [Runpod queue API](https://docs.runpod.io/serverless/endpoints/send-requests)
accepts outbound HTTPS from the web host. The worker calls ComfyUI at
`127.0.0.1:8188` inside the GPU container. Runpod receives the prompts and
images. Neither machine needs an inbound port for the trial.

The client sends a restricted Runpod API key in the authorization header.
It signs each job with a separate 32-byte key using HMAC-SHA256. Only the
payload and signature travel in the job. Keep both keys out of Git, Docker
build arguments and browser settings.

Set `UNFINISHED_WORKER_KEY` at runtime through
[Runpod Secrets](https://docs.runpod.io/pods/templates/secrets). Use a fresh
64-character lowercase hex value for each endpoint. The worker refuses to
start without it. It verifies the signature before passing the workflow to
ComfyUI and accepts signatures for ten minutes with 30 seconds of clock skew.
Replay detection covers one running worker. A restart clears that history.

An invalid signature still reaches the queue and can wake a billable worker.
Restrict the Runpod key to the trial endpoint. Keep the upstream debug API,
SSH and all public ports off. This image uses a Serverless queue. A standalone
[Pod with a public HTTP port](https://docs.runpod.io/pods/configuration/expose-ports)
would need a separate authenticated HTTP service.

`make test-worker` runs Python formatting, lint, type checks, unit tests
and a signature check between isolated Node and Python containers.

## Rehearse without a GPU

Run `make runpod-demo`. Docker disables networking and mounts two bundled
sample prints. The fake worker checks that the edit request carries the exact
bytes saved by the first job. It returns another sample print. The timings
measure the rehearsal only. CI runs the same command without credentials.

Each run has a private directory under `data/runpod/`, outside the public
web directory and excluded from Git and Docker builds. The trial uses the
same storage code as the app and leaves the app's media volume alone.
Open `generate.png` and `edit.png` side by side. These are hard links to the
saved originals. Each has a JSON report with its job ID and timings.

## Publish the worker image

Before publishing, check that the destination repository is private.
On the builder, sign in to the registry with Docker. Set
`IMAGEGEN_IMAGE=ghcr.io/your-user/unfinished-imagegen` in the builder's
`.env` or pass `IMAGEGEN_IMAGE` on the Make command line. Use a repository
without a tag. Include the registry hostname, such as `ghcr.io`, or a host
and port, such as `registry:5000`. Use `docker.io` explicitly for Docker Hub.
Keep registry credentials in Docker's credential store.

1. Run `make imagegen-tags` to preview the destination without building.
2. Run `make push-imagegen` to build the Linux amd64 image from `worker/`
   and push it with one tag based on the Git commit. Local changes under
   `worker/` add a `-dirty` suffix. The command leaves `latest` alone.
3. Save the printed `repository@sha256:…` reference for deployment. Tags
   can be overwritten. The digest identifies the exact image to deploy or
   restore. Give Runpod read access to the private repository.

The build runs on the selected Docker builder. Neither CI nor `make verify`
publishes images.

## Deploy and measure

1. Run `make setup-runpod` on the web host. It creates
   `~/.config/unfinished/runpod.json` with mode `600` and a random
   `workerKey`. Rerunning the command preserves the file.
2. [Publish the private worker image](#publish-the-worker-image) on the separate builder.
3. Deploy that image on a dedicated [queue endpoint](https://docs.runpod.io/serverless/endpoints/endpoint-configurations).
   Set zero active workers, one maximum worker, one job at a time, a 24 GB GPU
   and a 60-second idle timeout. Attach [persistent storage](#persistent-models)
   before starting the worker. Set `UNFINISHED_WORKER_KEY` to the stored
   `workerKey` through a [Runpod secret](#hugging-face-access). Use the image start command and
   leave S3 output disabled. Keep ComfyUI on container loopback.
4. Fill in `endpoint` with the endpoint ID and `apiKey` with the restricted
   Runpod key in the local settings file. The runner reads the file on stdin.
   Neither key belongs in a command line or an issue.
5. For a paid trial from idle, wait for zero running workers and an empty queue.
   A scaled-down worker can still appear as Idle. Run
   `make runpod-live TRIAL=cabin-01 CONFIRM=two-paid-jobs`. The client
   submits the summer scene, saves the PNG and immediately asks for snow.
   A trial name can run only once in the same results directory, including
   after a failure. Use a new name only after checking the previous attempt.
6. Compare the door, canoe and framing. Record the GPU, peak VRAM, worker
   startup time and billed seconds from Runpod. Verify scale-down after the
   edit. Check the [billing dashboard](https://docs.runpod.io/serverless/pricing)
   for the actual charge. Disable the endpoint when finished.

Each report includes `wallMs` through receipt of the result and `totalMs`
through saving the PNG. The live reports also include Runpod's `delayMs`
and `executionMs` when available. Queue delay alone cannot identify cold
start time. Use the worker logs to confirm whether the edit reused the worker.

## Measure startup

Compare runs with the same GPU type and a populated persistent volume.
Set `COMFY_LOG_LEVEL=INFO` on the template for model loading messages and
ComfyUI's prompt execution time. The default is `WARNING`.

- Check the three `Startup` lines for the GPU check, model setup and ComfyUI
  launch. The total ends when the local ComfyUI API responds, before the
  Runpod SDK connects. The per-file `Ready` times overlap.
- Compare `delayMs` with that total. The wait before pickup can also include
  scheduling, container launch and SDK startup.
- The `Render` line times the worker's ComfyUI request through image retrieval
  and encoding. The first request can include loading weights into GPU memory.
  Compare it with the next request on the same worker. An edit also encodes
  a reference image, so it does not measure warm generation alone.
- Check `totalMs` for the wait through saving the result. Moving work into
  startup can reduce execution time without reducing that wait.
