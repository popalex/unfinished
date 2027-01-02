"""Validate the trial graphs with ComfyUI on the CPU during the image build."""

import base64
import io
from pathlib import Path
from tempfile import TemporaryDirectory

import main  # type: ignore[import-not-found]
from PIL import Image

from klein import workflow
from prepare_models import MODELS


def check_graphs() -> None:
    root = Path("/comfyui")
    for model in MODELS:
        path = root / "models" / model.path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.touch()
    loop, _, _ = main.start_comfyui()
    image = io.BytesIO()
    Image.new("RGB", (1024, 1024)).save(image, format="PNG")
    reference = base64.b64encode(image.getvalue()).decode()
    for mode in ("generate", "edit"):
        data: dict[str, object] = {"operation": mode, "seed": 1, "prompt": "Cabin"}
        if mode == "edit":
            data["reference"] = reference
        with TemporaryDirectory(dir=root / "input") as source:
            request = workflow(data, Path(source), root / "output" / "trial")
            valid, error, _, failures = loop.run_until_complete(
                main.execution.validate_prompt(mode, request["workflow"], None)
            )
            if not valid or failures:
                raise RuntimeError(f"Invalid {mode} graph. {error} {failures}")
            print(f"ComfyUI accepted the {mode} graph.")


if __name__ == "__main__":
    check_graphs()
