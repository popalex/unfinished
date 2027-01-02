"""Copy verified model weights from persistent storage to the worker disk."""

import hashlib
import os
import shutil
import signal
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from http.client import HTTPException, HTTPResponse
from pathlib import Path
from time import monotonic
from types import FrameType
from typing import cast
from urllib.error import HTTPError
from urllib.request import Request, urlopen


@dataclass(frozen=True)
class Model:
    path: str
    url: str
    size: int
    sha256: str


MODELS = (
    Model(
        "diffusion_models/flux-2-klein-4b-fp8.safetensors",
        "https://huggingface.co/black-forest-labs/FLUX.2-klein-4b-fp8/resolve/5b4408e59397a4a37ccb46afe426d8ed86379441/flux-2-klein-4b-fp8.safetensors",
        4_070_624_520,
        "97ed34fe0567e436200f2faee3939b88f2b5d99f8af2a4dc16532c4245c0ccb6",
    ),
    Model(
        "text_encoders/qwen_3_4b.safetensors",
        "https://huggingface.co/Comfy-Org/Flux-2-Klein-4B/resolve/5b3abca5c0dc1ecd4eaf3340868d09063fc1c965/split_files/text_encoders/qwen_3_4b.safetensors",
        8_044_982_048,
        "6c671498573ac2f7a5501502ccce8d2b08ea6ca2f661c458e708f36b36edfc5a",
    ),
    Model(
        "vae/flux2-vae.safetensors",
        "https://huggingface.co/Comfy-Org/Flux-2-Dev/resolve/9630c1b4b6e690497ae0c19bb6b1b35d4ebedcb7/split_files/vae/flux2-vae.safetensors",
        336_213_556,
        "d64f3a68e1cc4f9f4e29b6e0da38a0204fe9a49f2d4053f0ec1fa1ca02f9c4b5",
    ),
)


VOLUME = Path("/runpod-volume")
ROOT = Path("/models")
COMFY = Path("/comfyui/models")
DISK_RESERVE = 1024**3
CHUNK_SIZE = 4 * 1024 * 1024


class SetupError(Exception):
    """A startup error safe to print in the worker log."""


def expired(signum: int, frame: FrameType | None) -> None:
    raise SetupError("Model setup exceeded ten minutes")


def model_root() -> Path:
    # mountinfo includes bind mounts that os.path.ismount can miss.
    mounts = {}
    for row in Path("/proc/self/mountinfo").read_text().splitlines():
        fields, filesystem = row.split(" - ", 1)
        mounts[Path(fields.split()[4])] = filesystem.split()[0]
    mount = ROOT if ROOT in mounts else VOLUME
    if mount not in mounts:
        raise SetupError("Attach persistent storage at /runpod-volume or /models")
    if mounts[mount] in {"tmpfs", "ramfs", "devtmpfs"}:
        raise SetupError(
            f"Replace the in-memory mount at {mount} with persistent storage"
        )
    if mount == ROOT:
        return ROOT

    target = VOLUME / "models"
    if target.is_symlink():
        raise SetupError("Expected a directory at /runpod-volume/models")
    target.mkdir(exist_ok=True)
    if ROOT.is_symlink() and ROOT.readlink() == target:
        return ROOT
    if ROOT.is_symlink() or ROOT.exists():
        try:
            ROOT.rmdir()
        except OSError as error:
            raise SetupError(
                "A conflicting file, link or nonempty directory blocks /models"
            ) from error
    ROOT.symlink_to(target, target_is_directory=True)
    return ROOT


def local_ready(path: Path, model: Model) -> bool:
    if path.is_symlink() or not path.is_file() or path.stat().st_size != model.size:
        return False
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest() == model.sha256


def staging_path(destination: Path) -> Path:
    return destination.with_name(f".{destination.name}.unfinished-part")


def verify_and_copy(path: Path, model: Model, destination: Path) -> bool:
    try:
        if path.is_symlink() or not path.is_file() or path.stat().st_size != model.size:
            return False
        source = path.open("rb")
    except FileNotFoundError:
        # Another worker may have removed a failed download.
        return False
    digest = hashlib.sha256()
    copied = 0
    staged = staging_path(destination)
    with source:
        file = staged.open("xb")
        try:
            with file:
                while chunk := source.read(CHUNK_SIZE):
                    copied += len(chunk)
                    if copied > model.size:
                        return False
                    digest.update(chunk)
                    file.write(chunk)
            if copied != model.size or digest.hexdigest() != model.sha256:
                return False
            staged.replace(destination)
        finally:
            staged.unlink(missing_ok=True)
    return True


def open_model(url: str) -> HTTPResponse:
    request = Request(url)
    token = os.environ.get("HF_TOKEN")
    if token and request.type == "https" and request.host == "huggingface.co":
        if not token.isascii() or not token.isprintable() or " " in token:
            raise SetupError("Check the HF_TOKEN secret mapping in Runpod")
        # Hugging Face redirects downloads to signed URLs on other hosts.
        request.add_unredirected_header("Authorization", f"Bearer {token}")
    try:
        return cast(HTTPResponse, urlopen(request, timeout=30))
    except HTTPError as error:
        error.close()
        if error.code in (401, 403):
            raise SetupError(
                "Download denied. Check HF_TOKEN and model access on Hugging Face"
            ) from None
        raise SetupError(f"Model download returned HTTP {error.code}") from None


def download(model: Model, path: Path, destination: Path) -> None:
    written = 0
    progress = 0
    print(f"Downloading {model.path} ({model.size:,} bytes)", flush=True)
    with open_model(model.url) as response:
        if response.status != 200:
            raise SetupError("Unexpected HTTP status")
        file = path.open("xb")
        try:
            with file:
                while chunk := response.read(CHUNK_SIZE):
                    written += len(chunk)
                    if written > model.size:
                        raise SetupError("Model exceeds expected size")
                    file.write(chunk)
                    percent = written * 100 // model.size
                    if percent >= progress + 10:
                        print(f"{model.path} {percent}%", flush=True)
                        progress = percent
            if written != model.size:
                raise SetupError("Model size or checksum mismatch")
        except Exception:
            path.unlink(missing_ok=True)
            raise
    # A local disk error must not discard a complete volume download.
    if not verify_and_copy(path, model, destination):
        path.unlink(missing_ok=True)
        raise SetupError("Model size or checksum mismatch")


def stage_cached(model: Model, root: Path) -> Path | None:
    """Return the cache directory if the worker needs to download a model."""
    started = monotonic()
    cache = root / "unfinished" / model.sha256
    if cache.parent.is_symlink() or cache.is_symlink():
        raise SetupError("Unexpected link in the model cache")
    cache.mkdir(parents=True, exist_ok=True)
    destination = COMFY / model.path
    destination.parent.mkdir(parents=True, exist_ok=True)

    print(f"Checking {model.path}", flush=True)
    for candidate in cache.iterdir():
        if verify_and_copy(candidate, model, destination):
            elapsed = monotonic() - started
            print(
                f"Ready {model.path} source=volume elapsed={elapsed:.2f}s", flush=True
            )
            return None
    return cache


def stage_models(root: Path, pending: list[Model]) -> None:
    with ThreadPoolExecutor(max_workers=3) as pool:
        checks = [(model, pool.submit(stage_cached, model, root)) for model in pending]
    checked = [(model, result.result()) for model, result in checks]
    for model, cache in checked:
        if cache is None:
            continue
        # Serialize downloads and use unique names on volumes without file locks.
        started = monotonic()
        destination = COMFY / model.path
        source = cache / f"{uuid.uuid4().hex}-{destination.name}"
        download(model, source, destination)
        elapsed = monotonic() - started
        print(f"Ready {model.path} source=download elapsed={elapsed:.2f}s", flush=True)


def main() -> int:
    previous = signal.signal(signal.SIGALRM, expired)
    signal.alarm(600)
    try:
        token = os.environ.get("HF_TOKEN")
        if token and token == os.environ.get("UNFINISHED_WORKER_KEY"):
            raise SetupError(
                "HF_TOKEN and UNFINISHED_WORKER_KEY must use separate secrets"
            )
        root = model_root()
        COMFY.mkdir(parents=True, exist_ok=True)
        pending = []
        for model in MODELS:
            started = monotonic()
            local = COMFY / model.path
            if COMFY.is_symlink() or local.parent.is_symlink():
                raise SetupError("Unexpected link in the worker model directory")
            staging_path(local).unlink(missing_ok=True)
            if local_ready(local, model):
                elapsed = monotonic() - started
                print(
                    f"Ready {model.path} source=local elapsed={elapsed:.2f}s",
                    flush=True,
                )
            else:
                # Reclaim damaged worker copies before sizing their replacements.
                if local.is_symlink() or local.is_file():
                    local.unlink()
                pending.append(model)
        needed = sum(model.size for model in pending) + DISK_RESERVE
        free = shutil.disk_usage(COMFY).free
        if free < needed:
            raise SetupError(
                f"Container disk needs {needed:,} free bytes, found {free:,}. "
                "Increase the worker container disk."
            )
        stage_models(root, pending)
        return 0
    except SetupError as error:
        print(f"Model setup failed. {error}", file=sys.stderr)
    except (OSError, HTTPException, ValueError) as error:
        # Redirect URLs can contain signed download credentials.
        print(
            f"Model setup failed ({type(error).__name__}). Check the volume and model source.",
            file=sys.stderr,
        )
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, previous)
    return 1


if __name__ == "__main__":
    sys.exit(main())
