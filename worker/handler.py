import os
from collections.abc import Callable
from typing import Any

from guard import Guard

type Job = dict[str, Any]
type Handler = Callable[[Job], Job]


def protect(guard: Guard, render: Handler) -> Handler:
    def handle(job: Job) -> Job:
        data = guard.verify(job.get("input"))
        if data is None:
            return {"error": "Unauthorized job"}
        return render({"id": job["id"], "input": data})

    return handle


if __name__ == "__main__":
    guard = Guard(os.environ.pop("UNFINISHED_WORKER_KEY", ""))
    import comfy_worker  # type: ignore[import-not-found]
    import runpod  # type: ignore[import-not-found]

    runpod.serverless.start({"handler": protect(guard, comfy_worker.handler)})
