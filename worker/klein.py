"""Build the two trial graphs here so callers cannot choose ComfyUI nodes."""

import base64
import io
from pathlib import Path
from typing import Any

from PIL import Image


def validate_png(encoded: object) -> bytes:
    if not isinstance(encoded, str) or not 0 < len(encoded) <= 8 * 1024 * 1024:
        raise ValueError
    data = base64.b64decode(encoded, validate=True)
    try:
        with Image.open(io.BytesIO(data), formats=["PNG"]) as image:
            if image.size != (1024, 1024) or getattr(image, "n_frames", 1) != 1:
                raise ValueError
            image.load()
    except (OSError, SyntaxError, Image.DecompressionBombError) as error:
        raise ValueError from error
    return data


def node(kind: str, **inputs: object) -> dict[str, Any]:
    return {"class_type": kind, "inputs": inputs}


def workflow(data: dict[str, Any], source: Path, target: Path) -> dict[str, Any]:
    edit = "reference" in data
    keys = {"prompt", "seed", "operation"}
    if edit:
        keys.add("reference")
    if set(data) != keys or data["operation"] != ("edit" if edit else "generate"):
        raise ValueError
    prompt = data["prompt"]
    seed = data["seed"]
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 1000:
        raise ValueError
    if type(seed) is not int or not 0 <= seed < 2**53:
        raise ValueError

    graph = {
        "1": node(
            "UNETLoader",
            unet_name="flux-2-klein-4b-fp8.safetensors",
            weight_dtype="default",
        ),
        "2": node(
            "CLIPLoader",
            clip_name="qwen_3_4b.safetensors",
            type="flux2",
            device="default",
        ),
        "3": node("VAELoader", vae_name="flux2-vae.safetensors"),
        "4": node("CLIPTextEncode", text=prompt, clip=["2", 0]),
        "5": node("ConditioningZeroOut", conditioning=["4", 0]),
        "6": node("EmptyFlux2LatentImage", width=1024, height=1024, batch_size=1),
        "7": node("Flux2Scheduler", width=1024, height=1024, steps=4),
        "8": node("KSamplerSelect", sampler_name="euler"),
        "9": node("RandomNoise", noise_seed=seed),
        "10": node(
            "CFGGuider",
            model=["1", 0],
            cfg=1,
            positive=["16" if edit else "4", 0],
            negative=["17" if edit else "5", 0],
        ),
        "11": node(
            "SamplerCustomAdvanced",
            noise=["9", 0],
            guider=["10", 0],
            sampler=["8", 0],
            sigmas=["7", 0],
            latent_image=["6", 0],
        ),
        "12": node("VAEDecode", samples=["11", 0], vae=["3", 0]),
        "13": node(
            "SaveImage", images=["12", 0], filename_prefix=f"{target.name}/result"
        ),
    }
    if not edit:
        return {"workflow": graph}
    png = validate_png(data["reference"])
    (source / "reference.png").write_bytes(png)
    filename = f"{source.name}/reference.png"
    graph.update(
        {
            "14": node("LoadImage", image=filename),
            "15": node("VAEEncode", pixels=["14", 0], vae=["3", 0]),
            "16": node("ReferenceLatent", conditioning=["4", 0], latent=["15", 0]),
            "17": node("ReferenceLatent", conditioning=["5", 0], latent=["15", 0]),
        }
    )
    return {"workflow": graph}
