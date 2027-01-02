import os
from collections.abc import Callable
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic
from typing import Any

from guard import Guard
from klein import workflow

type Job = dict[str, Any]
type Handler = Callable[[Job], Job]


def protect(guard: Guard, render: Handler, root: Path) -> Handler:
    inputs = root / "input"
    outputs = root / "output"
    inputs.mkdir(exist_ok=True)
    outputs.mkdir(exist_ok=True)

    def handle(job: Job) -> Job:
        data = guard.verify(job.get("input"))
        if data is None:
            return {"error": "Unauthorized job"}
        with (
            TemporaryDirectory(dir=inputs) as source,
            TemporaryDirectory(dir=outputs) as target,
        ):
            try:
                request = workflow(data, Path(source), Path(target))
            except ValueError:
                return {"error": "Invalid trial request"}
            started = monotonic()
            try:
                return render({"id": job["id"], "input": request})
            finally:
                elapsed = monotonic() - started
                print(f"Render {data['operation']} elapsed={elapsed:.2f}s", flush=True)

    return handle


if __name__ == "__main__":
    guard = Guard(os.environ.pop("UNFINISHED_WORKER_KEY", ""))
    import comfy_worker  # type: ignore[import-not-found]
    import runpod  # type: ignore[import-not-found]

    runpod.serverless.start(
        {"handler": protect(guard, comfy_worker.handler, Path("/comfyui"))}
    )
