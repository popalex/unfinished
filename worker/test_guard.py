import asyncio
import base64
import hmac
import io
import json
import secrets
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

from PIL import Image

from guard import Guard
from handler import protect
from prepare_models import MODELS

sample = {"operation": "generate", "prompt": "Cabin", "seed": 42}


def image(size: int) -> str:
    output = io.BytesIO()
    Image.new("RGB", (size, size)).save(output, "PNG")
    return base64.b64encode(output.getvalue()).decode()


class GuardTests(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.key = secrets.token_bytes(32)
        self.guard = Guard(self.key.hex())

    def signed(self, offset: int = 0, data: dict[str, Any] = sample) -> dict[str, str]:
        body = {"issued": int(time.time()) + offset, "input": data}
        payload = json.dumps(body)
        signature = hmac.digest(self.key, payload.encode(), "sha256").hex()
        return {"payload": payload, "signature": signature}

    def test_requires_a_configured_key(self) -> None:
        for value in ("", "short", "z" * 64):
            with self.assertRaises(ValueError):
                Guard(value)

    def test_rejects_bad_credentials_and_replay(self) -> None:
        job = self.signed()
        invalid: object
        for invalid in (
            None,
            {},
            {"workflow": {}},
            self.signed(-601),
            self.signed(60),
            {**job, "payload": job["payload"] + " "},
            {**job, "signature": secrets.token_hex(32)},
        ):
            self.assertIsNone(self.guard.verify(invalid))
        self.assertEqual(self.guard.verify(job), sample)
        self.assertIsNone(self.guard.verify(job))

    def test_only_authenticated_input_reaches_comfy(self) -> None:
        handle = protect(self.guard, lambda job: job, self.root)
        self.assertEqual(
            handle({"input": {"workflow": {}}}), {"error": "Unauthorized job"}
        )
        result = handle({"id": "trial", "input": self.signed(), "ignored": True})
        graph = result["input"]["workflow"]
        self.assertNotIn("ignored", result)
        self.assertNotIn("14", graph)
        self.assertEqual(
            graph["6"]["inputs"], {"width": 1024, "height": 1024, "batch_size": 1}
        )
        self.assertEqual(graph["7"]["inputs"]["steps"], 4)
        self.assertEqual(graph["9"]["inputs"]["noise_seed"], 42)
        self.assertEqual(graph["10"]["inputs"]["positive"], ["4", 0])
        paths = {Path(model.path).name for model in MODELS}
        for index, key in (("1", "unet_name"), ("2", "clip_name"), ("3", "vae_name")):
            self.assertIn(graph[index]["inputs"][key], paths)

    def test_edit_uses_one_reference_in_both_branches(self) -> None:
        handle = protect(self.guard, lambda job: job, self.root)
        data = {**sample, "operation": "edit", "reference": image(1024)}
        result = handle({"id": "edit", "input": self.signed(data=data)})["input"]
        graph = result["workflow"]
        self.assertNotIn("images", result)
        self.assertEqual(list((self.root / "input").iterdir()), [])
        self.assertEqual(list((self.root / "output").iterdir()), [])
        self.assertEqual(graph["10"]["inputs"]["positive"], ["16", 0])
        self.assertEqual(graph["10"]["inputs"]["negative"], ["17", 0])
        for index in ("16", "17"):
            self.assertEqual(graph[index]["inputs"]["latent"], ["15", 0])

    def test_render_timing_omits_job_content(self) -> None:
        handle = protect(self.guard, lambda job: {}, self.root)
        with redirect_stdout(io.StringIO()) as output:
            handle({"id": "trial", "input": self.signed()})
        self.assertRegex(output.getvalue(), r"^Render generate elapsed=\d+\.\d{2}s\n$")

    def test_signed_overrides_and_invalid_images_never_render(self) -> None:
        handle = protect(
            self.guard, lambda job: self.fail("unexpected render"), self.root
        )
        overrides: list[dict[str, Any]] = [
            {"workflow": {}},
            {"model": "other"},
            {"width": 4096},
            {"batch_size": 2},
            {"slot": 1},
            {"prompt": " "},
            {"seed": True},
            {"operation": "edit"},
            {"operation": "edit", "reference": image(32)},
            {"operation": "edit", "reference": "broken"},
            {"operation": "edit", "reference": "x" * 8388609},
        ]
        for change in overrides:
            job = {"id": "trial", "input": self.signed(data={**sample, **change})}
            self.assertEqual(handle(job), {"error": "Invalid trial request"})

    def test_partial_files_removed_on_failure_and_cancellation(self) -> None:
        reference = image(1024)
        data = {**sample, "operation": "edit", "reference": reference}
        for error in (RuntimeError, asyncio.CancelledError):

            def interrupted(
                job: dict[str, Any], error_type: type[BaseException] = error
            ) -> dict[str, Any]:
                graph = job["input"]["workflow"]
                source = self.root / "input" / graph["14"]["inputs"]["image"]
                self.assertEqual(source.read_bytes(), base64.b64decode(reference))
                target = self.root / "output" / graph["13"]["inputs"]["filename_prefix"]
                target.write_bytes(b"partial")
                raise error_type()

            handle = protect(Guard(self.key.hex()), interrupted, self.root)
            with self.assertRaises(error):
                handle({"id": "trial", "input": self.signed(data=data)})
            for folder in ("input", "output"):
                self.assertEqual(list((self.root / folder).iterdir()), [])
