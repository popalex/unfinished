# Runpod trial

The trial asks one question. Can a single on-demand worker draw a cabin,
then edit the same image while preserving the red door? Keep the chat and
all user files out of this experiment.

## Worker image

[The worker Dockerfile](../worker/Dockerfile) pins the published
[Runpod ComfyUI worker](https://github.com/runpod-workers/worker-comfyui/tree/5.10.0)
and checks the SHA-256 digest of each weight file. The base image supplies
the Python handler and ComfyUI. Run `make check-worker` for Docker's static
checks. It reads image metadata without downloading weights.

[The workflow](../scripts/runpod/klein.ts) uses the distilled
[FLUX.2 Klein 4B graph](https://docs.comfy.org/tutorials/flux/flux-2-klein)
with four Euler steps, guidance 1 and one 1024 × 1024 output. An edit
encodes the first PNG as a reference for both conditioning branches.
The client accepts one inline PNG, decodes it and removes metadata.
It ignores remote filenames and rejects URLs.

The GPU image build downloads about 12.5 GB of model files in addition to
the base image. Use a separate Linux amd64 builder with enough free space.
Review the linked model terms before publishing an image. Keep the image
and endpoint private. Anyone with endpoint access can submit a ComfyUI
workflow. Use only the trial prompts and keep private photos off this worker.

## Job limits

The [client](../scripts/runpod/client.ts) submits each job once through
[Runpod's queue API](https://docs.runpod.io/serverless/endpoints/send-requests).
It caps requests and responses at 9 MB each. It allows five minutes of
execution within a ten-minute job lifetime. Each HTTP call has a 15-second
timeout. Polls start half a second apart and slow to one every five seconds.

If submission times out, check the Runpod queue before starting another
trial. The previous job might still be running. When the client knows the
job ID it asks Runpod to cancel on interruption or polling failure.
Check the job in the console if Runpod does not confirm cancellation.
