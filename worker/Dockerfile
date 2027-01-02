FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uv
FROM python:3.12.16-slim-bookworm@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2 AS python

FROM python AS sources
# ComfyUI 0.34.0 and the Runpod worker 5.10.0.
ADD --checksum=sha256:6d8ab87ec1250e60101f0caf9e11658834c29d9cd76c9174e2b84ec9436f4886 \
    https://codeload.github.com/Comfy-Org/ComfyUI/tar.gz/12d5279438bfefc058a269eae805ceab6047777f /src/comfy.tar.gz
ADD --checksum=sha256:c4a3bd815159bf49d9d2c11ac6360ee64b03a63a0126c8db054febc7b570ded2 \
    https://codeload.github.com/runpod-workers/worker-comfyui/tar.gz/724802bf26597b12255dfa8a5bfb4e6fe86bbedd /src/runpod.tar.gz
RUN mkdir /comfyui /runpod \
    && tar -xzf /src/comfy.tar.gz --strip-components=1 -C /comfyui \
    && tar -xzf /src/runpod.tar.gz --strip-components=1 -C /runpod

FROM sources AS inputs
COPY requirements.in /
RUN sha256sum /requirements.in /comfyui/requirements.txt | sed 's/^/# /' > /inputs

FROM inputs AS resolve
RUN --mount=from=uv,source=/uv,target=/bin/uv \
    uv pip compile --no-header --no-annotate --only-binary :all: -o /pins /requirements.in \
    && cat /inputs /pins > /requirements.lock

FROM scratch AS lock
COPY --from=resolve /requirements.lock /

FROM inputs AS checked
COPY requirements.lock /
RUN head -n 2 /requirements.lock | cmp /inputs - || { echo "Run make lock-imagegen" >&2; exit 1; }

FROM python AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    NVIDIA_VISIBLE_DEVICES=all NVIDIA_DRIVER_CAPABILITIES=compute,utility \
    COMFY_LOG_LEVEL=WARNING WEBSOCKET_TRACE=false

# The CUDA-enabled PyTorch wheels bring their own runtime libraries.
RUN --mount=from=uv,source=/uv,target=/bin/uv \
    --mount=from=checked,source=/requirements.lock,target=/requirements.lock \
    uv pip install --system --no-cache --no-deps --only-binary :all: -r /requirements.lock \
    && uv pip check --system

COPY --from=sources /comfyui /comfyui
COPY --from=sources /runpod/handler.py /comfy_worker.py
COPY --from=sources /runpod/src/network_volume.py /
COPY --from=sources /runpod/LICENSE /runpod-worker-LICENSE

COPY guard.py handler.py klein.py /
COPY start.sh prepare_models.py /unfinished/

# The offline test validates both graphs against temporary model filenames.
RUN --network=none --mount=type=bind,source=smoke.py,target=/smoke.py \
    --mount=type=tmpfs,target=/comfyui/models \
    --mount=type=tmpfs,target=/comfyui/user --mount=type=tmpfs,target=/root/.cache \
    bash -n /unfinished/start.sh \
    && python -c "import comfy_worker, handler, torch; assert torch.version.cuda == '13.0'" \
    && PYTHONPATH=/comfyui:/unfinished timeout 300 python /smoke.py --cpu

CMD ["/bin/bash", "/unfinished/start.sh"]
