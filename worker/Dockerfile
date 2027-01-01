FROM runpod/worker-comfyui:5.10.0-base@sha256:e9d18d3db15839ebb10c10c824109fc2956f31ef7bf21916220c008855b0d538

ENV COMFY_LOG_LEVEL=WARNING WEBSOCKET_TRACE=false

RUN mv /handler.py /comfy_worker.py
COPY guard.py handler.py klein.py /
COPY start.sh prepare_models.py /unfinished/
CMD ["/bin/bash", "/unfinished/start.sh"]
