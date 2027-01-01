# Build only on the GPU image builder. The model files total about 12.5 GB.
FROM runpod/worker-comfyui:5.10.0-base@sha256:e9d18d3db15839ebb10c10c824109fc2956f31ef7bf21916220c008855b0d538

ENV COMFY_LOG_LEVEL=WARNING WEBSOCKET_TRACE=false
ADD --chmod=0644 --checksum=sha256:97ed34fe0567e436200f2faee3939b88f2b5d99f8af2a4dc16532c4245c0ccb6 \
    https://huggingface.co/black-forest-labs/FLUX.2-klein-4b-fp8/resolve/5b4408e59397a4a37ccb46afe426d8ed86379441/flux-2-klein-4b-fp8.safetensors \
    /comfyui/models/diffusion_models/flux-2-klein-4b-fp8.safetensors
ADD --chmod=0644 --checksum=sha256:6c671498573ac2f7a5501502ccce8d2b08ea6ca2f661c458e708f36b36edfc5a \
    https://huggingface.co/Comfy-Org/Flux-2-Klein-4B/resolve/5b3abca5c0dc1ecd4eaf3340868d09063fc1c965/split_files/text_encoders/qwen_3_4b.safetensors \
    /comfyui/models/text_encoders/qwen_3_4b.safetensors
ADD --chmod=0644 --checksum=sha256:d64f3a68e1cc4f9f4e29b6e0da38a0204fe9a49f2d4053f0ec1fa1ca02f9c4b5 \
    https://huggingface.co/Comfy-Org/Flux-2-Dev/resolve/9630c1b4b6e690497ae0c19bb6b1b35d4ebedcb7/split_files/vae/flux2-vae.safetensors \
    /comfyui/models/vae/flux2-vae.safetensors

RUN mv /handler.py /comfy_worker.py
COPY guard.py handler.py klein.py /
COPY start.sh /unfinished/start.sh
CMD ["/bin/bash", "/unfinished/start.sh"]
