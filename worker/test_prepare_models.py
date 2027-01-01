import hashlib
import io
import signal
import time
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import prepare_models as startup


class Download(io.BytesIO):
    status = 200


class ModelStartupTests(unittest.TestCase):
    def setUp(self) -> None:
        tmp = Path(self.enterContext(TemporaryDirectory()))
        self.volume = tmp / "runpod-volume"
        self.volume.mkdir()
        self.root = tmp / "models"
        self.comfy = tmp / "comfyui/models"
        self.data = b"small model fixture"
        self.model = startup.Model(
            "diffusion_models/demo.safetensors",
            "https://example.invalid/model",
            len(self.data),
            hashlib.sha256(self.data).hexdigest(),
        )
        self.link = self.comfy / self.model.path
        self.cache = self.root / "unfinished" / self.model.sha256
        self.enterContext(
            patch.multiple(
                startup,
                ROOT=self.root,
                VOLUME=self.volume,
                COMFY=self.comfy,
                MODELS=(self.model,),
            )
        )
        self.mounts = self.enterContext(patch.object(Path, "read_text"))
        self.mounts.return_value = f"1 0 0:1 / {self.volume} rw - volume"
        self.fetch = self.enterContext(patch.object(startup, "urlopen"))
        self.fetch.return_value = Download(self.data)
        self.errors = self.enterContext(redirect_stderr(io.StringIO()))
        self.enterContext(redirect_stdout(io.StringIO()))

    def test_serverless_restart_reuses_verified_volume(self) -> None:
        self.root.mkdir()
        self.assertEqual(startup.main(), 0)
        self.fetch.assert_called_once_with(self.model.url, timeout=30)
        self.assertEqual(self.root.readlink(), self.volume / "models")
        source = self.link.resolve(strict=True)
        self.assertTrue(source.is_relative_to(self.volume))
        self.assertEqual(self.link.read_bytes(), self.data)

        self.root.unlink()
        self.link.unlink()
        self.fetch.reset_mock()
        self.assertEqual(startup.main(), 0)
        self.assertEqual(startup.main(), 0)
        self.fetch.assert_not_called()
        self.assertEqual(self.link.resolve(strict=True), source)

    def test_direct_models_mount(self) -> None:
        self.root.mkdir()
        self.mounts.return_value = f"2 1 0:1 / {self.root} rw - volume"
        self.assertEqual(startup.main(), 0)
        self.assertFalse(self.root.is_symlink())
        self.assertTrue(self.link.resolve(strict=True).is_relative_to(self.root))
        self.assertEqual(self.link.read_bytes(), self.data)

    def test_no_download_to_container_disk(self) -> None:
        self.root.mkdir()
        self.mounts.return_value = f"3 1 0:1 / {self.volume}-other rw - volume"
        self.assertEqual(startup.main(), 1)
        self.assertIn("Attach persistent storage", self.errors.getvalue())
        self.fetch.assert_not_called()

    def test_refuses_memory_mount_even_when_another_volume_exists(self) -> None:
        for mount in (self.root, self.volume):
            with self.subTest(mount=mount):
                self.mounts.return_value = (
                    f"1 0 0:1 / {self.volume} rw - nfs server rw\n"
                    f"2 1 0:2 / {mount} rw - tmpfs tmpfs rw"
                )
                self.assertEqual(startup.main(), 1)
                self.assertIn("in-memory mount", self.errors.getvalue())
                self.fetch.assert_not_called()

    def test_preserves_existing_models(self) -> None:
        self.root.mkdir()
        existing = self.root / "other"
        existing.write_bytes(self.data)
        self.assertEqual(startup.main(), 1)
        self.assertIn("blocks /models", self.errors.getvalue())
        self.assertEqual(existing.read_bytes(), self.data)
        self.fetch.assert_not_called()

    def test_rejects_redirected_cache(self) -> None:
        (self.volume / "models").symlink_to(self.volume.parent)
        self.assertEqual(startup.main(), 1)
        self.fetch.assert_not_called()

    def test_recovers_from_partial_and_corrupt_files_without_replacing_them(
        self,
    ) -> None:
        self.assertEqual(startup.main(), 0)
        damaged = self.link.resolve(strict=True)
        damaged.write_bytes(b"x" * len(self.data))
        (self.cache / "partial").write_bytes(self.data[:2])
        self.fetch.return_value = Download(self.data)
        self.assertEqual(startup.main(), 0)
        self.assertEqual(self.fetch.call_count, 2)
        self.assertEqual(self.link.read_bytes(), self.data)
        self.assertEqual(damaged.read_bytes(), b"x" * len(self.data))

    def test_rejects_short_oversized_and_wrong_digest(self) -> None:
        for payload in (self.data[:-1], self.data + b"!", b"x" * len(self.data)):
            with self.subTest(payload=payload):
                self.fetch.return_value = Download(payload)
                self.assertEqual(startup.main(), 1)
                self.assertEqual(list(self.cache.iterdir()), [])
                self.assertFalse(self.link.is_symlink())

    def test_interruption_removes_partial_file_and_hides_signed_url(self) -> None:
        self.fetch.reset_mock(return_value=True)
        self.fetch.return_value.__enter__.return_value.status = 200
        self.fetch.return_value.__enter__.return_value.read.side_effect = [
            self.data[:3],
            TimeoutError("private-url"),
        ]
        self.assertEqual(startup.main(), 1)
        self.assertNotIn("private-url", self.errors.getvalue())
        self.assertIn("TimeoutError", self.errors.getvalue())
        self.assertEqual(list(self.cache.iterdir()), [])
        self.assertFalse(self.link.is_symlink())

    def test_deadline_interrupts_a_blocked_download(self) -> None:
        class SlowDownload(Download):
            def read(self, size: int | None = -1) -> bytes:
                if self.tell() == 0:
                    return super().read(3)
                remaining, _ = signal.getitimer(signal.ITIMER_REAL)
                if not 0 < remaining <= 600:
                    raise AssertionError("Missing startup deadline")
                signal.setitimer(signal.ITIMER_REAL, 0.02)
                time.sleep(1)
                raise AssertionError("Download still running")

        self.fetch.return_value = SlowDownload(self.data)
        self.assertEqual(startup.main(), 1)
        self.assertIn("exceeded ten minutes", self.errors.getvalue())
        self.assertEqual(signal.alarm(0), 0)
        self.assertEqual(list(self.cache.iterdir()), [])
        self.assertFalse(self.link.is_symlink())
