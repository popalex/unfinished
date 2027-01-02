FROM python:3.12.16-slim-bookworm
RUN pip install --no-cache-dir ruff==0.17.8 mypy==2.5.0 pillow==13.0.0
ENV PYTHONDONTWRITEBYTECODE=1 MYPY_CACHE_DIR=/tmp/mypy RUFF_NO_CACHE=true
WORKDIR /work
USER 65534
