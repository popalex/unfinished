import hashlib
import io
import os
import secrets
import shutil
import signal
import threading
import time
import unittest
from contextlib import redirect_stderr, redirect_stdout
from http.client import HTTPMessage
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from typing import IO, Any
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler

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
            "https://huggingface.co/example/model",
            len(self.data),
            hashlib.sha256(self.data).hexdigest(),
        )
        self.local = self.comfy / self.model.path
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
        self.logs = self.enterContext(redirect_stdout(io.StringIO()))
        self.enterContext(patch.dict(os.environ, {"HF_TOKEN": ""}))

    def test_serverless_restart_reuses_verified_volume(self) -> None:
        self.root.mkdir()
        self.assertEqual(startup.main(), 0)
        self.fetch.assert_called_once()
        request = self.fetch.call_args.args[0]
        self.assertEqual(request.full_url, self.model.url)
        self.assertFalse(request.has_header("Authorization"))
        self.assertEqual(self.fetch.call_args.kwargs["timeout"], 30)
        self.assertEqual(self.root.readlink(), self.volume / "models")
        (source,) = self.cache.iterdir()
        self.assertTrue(source.resolve().is_relative_to(self.volume))
        self.assertFalse(self.local.is_symlink())
        self.assertFalse(self.local.samefile(source))
        self.assertEqual(self.local.read_bytes(), self.data)
        self.assertIn("source=download elapsed=", self.logs.getvalue())

        self.root.unlink()
        self.local.unlink()
        self.fetch.reset_mock()
        self.assertEqual(startup.main(), 0)
        self.assertIn("source=volume elapsed=", self.logs.getvalue())
        self.assertEqual(self.local.read_bytes(), self.data)
        source.unlink()
        self.assertEqual(startup.main(), 0)
        self.fetch.assert_not_called()
        self.assertIn("source=local elapsed=", self.logs.getvalue())
        self.assertEqual(self.local.read_bytes(), self.data)

    def test_low_disk_stops_before_download(self) -> None:
        with patch.object(shutil, "disk_usage") as usage:
            usage.return_value.free = startup.DISK_RESERVE + self.model.size - 1
            self.assertEqual(startup.main(), 1)
        self.assertIn("Container disk needs", self.errors.getvalue())
        self.fetch.assert_not_called()

    def test_damaged_local_file_is_replaced_from_volume(self) -> None:
        self.assertEqual(startup.main(), 0)
        self.local.write_bytes(b"x" * len(self.data))
        with patch.object(shutil, "disk_usage") as usage:

            def disk_space(path: Path) -> object:
                self.assertFalse(self.local.exists())
                return SimpleNamespace(free=startup.DISK_RESERVE + self.model.size)

            usage.side_effect = disk_space
            self.assertEqual(startup.main(), 0)
        self.assertEqual(self.local.read_bytes(), self.data)
        self.fetch.assert_called_once()

    def test_removes_only_worker_staging_file_before_disk_check(self) -> None:
        self.local.parent.mkdir(parents=True)
        partial = startup.staging_path(self.local)
        partial.write_bytes(self.data)
        other = self.local.parent / "other.part"
        other.write_bytes(b"untouched")
        with patch.object(shutil, "disk_usage") as usage:
            usage.return_value.free = 0
            self.assertEqual(startup.main(), 1)
        self.assertIn("Container disk needs", self.errors.getvalue())
        self.assertFalse(partial.exists())
        self.assertEqual(other.read_bytes(), b"untouched")

    def test_rejects_redirected_local_directory_before_cleanup(self) -> None:
        self.comfy.mkdir(parents=True)
        self.local.parent.symlink_to(self.volume)
        protected = self.volume / self.local.name
        protected.write_bytes(b"untouched")
        self.assertEqual(startup.main(), 1)
        self.assertEqual(protected.read_bytes(), b"untouched")
        self.fetch.assert_not_called()

    def test_all_cache_checks_must_succeed_before_downloads(self) -> None:
        second = startup.Model("vae/test", "unused", 1, "b" * 64)
        cache = self.volume / "models" / "unfinished" / second.sha256
        cache.parent.mkdir(parents=True)
        cache.symlink_to(self.volume)
        with patch.object(startup, "MODELS", (self.model, second)):
            self.assertEqual(startup.main(), 1)
        self.assertIn("Unexpected link", self.errors.getvalue())
        self.fetch.assert_not_called()

    def test_replaces_local_link_without_touching_target(self) -> None:
        self.assertEqual(startup.main(), 0)
        self.local.unlink()
        target = self.volume / "unrelated"
        target.write_bytes(self.data)
        self.local.symlink_to(target)
        self.assertEqual(startup.main(), 0)
        self.assertFalse(self.local.is_symlink())
        self.assertEqual(target.read_bytes(), self.data)
        self.fetch.assert_called_once()

    def test_first_copy_failure_preserves_completed_download_for_retry(self) -> None:
        with patch.object(Path, "replace", side_effect=OSError("disk error")):
            self.assertEqual(startup.main(), 1)
        self.assertEqual(next(self.cache.iterdir()).read_bytes(), self.data)
        self.assertEqual(list(self.local.parent.iterdir()), [])
        self.assertEqual(startup.main(), 0)
        self.assertEqual(self.local.read_bytes(), self.data)
        self.fetch.assert_called_once()

    def test_failed_copy_keeps_cache_and_hides_partial_local_file(self) -> None:
        self.assertEqual(startup.main(), 0)
        self.local.unlink()
        with patch.object(Path, "replace", side_effect=OSError("disk error")):
            self.assertEqual(startup.main(), 1)
        self.assertEqual(list(self.local.parent.iterdir()), [])
        self.assertEqual(startup.main(), 0)
        self.fetch.assert_called_once()

    def test_cache_hit_reads_remote_weights_once(self) -> None:
        self.assertEqual(startup.main(), 0)
        self.local.unlink()
        (source,) = self.cache.iterdir()
        reads = []
        original = Path.open

        def track(path: Path, mode: str) -> IO[Any]:
            if path == source:
                reads.append(mode)
            return original(path, mode)

        with patch.object(Path, "open", track):
            self.assertEqual(startup.main(), 0)
        self.assertEqual(reads, ["rb"])

    def test_reads_independent_cached_models_concurrently(self) -> None:
        models = []
        for index in range(3):
            data = self.data + bytes([index])
            digest = hashlib.sha256(data).hexdigest()
            cache = self.volume / "models" / "unfinished" / digest
            cache.mkdir(parents=True)
            (cache / "weights").write_bytes(data)
            models.append(startup.Model(f"test/{index}", "unused", len(data), digest))

        barrier = threading.Barrier(3, timeout=5)
        copy = startup.verify_and_copy

        def verify(path: Path, model: startup.Model, destination: Path) -> bool:
            barrier.wait()
            return copy(path, model, destination)

        with patch.multiple(startup, MODELS=tuple(models), verify_and_copy=verify):
            self.assertEqual(startup.main(), 0)
        self.fetch.assert_not_called()
        for index, model in enumerate(models):
            self.assertEqual(
                (self.comfy / model.path).read_bytes(), self.data + bytes([index])
            )

    def test_only_initial_hugging_face_request_gets_the_token(self) -> None:
        token = secrets.token_hex(16)
        os.environ["HF_TOKEN"] = token
        self.assertEqual(startup.main(), 0)
        request = self.fetch.call_args.args[0]
        self.assertEqual(request.get_header("Authorization"), f"Bearer {token}")
        redirected = HTTPRedirectHandler().redirect_request(
            request,
            self.fetch.return_value,
            302,
            "Found",
            HTTPMessage(),
            "https://cdn.invalid/file",
        )
        assert redirected is not None
        self.assertFalse(redirected.has_header("Authorization"))
        self.assertNotIn(token, self.logs.getvalue() + self.errors.getvalue())

    def test_other_origins_never_receive_the_token(self) -> None:
        os.environ["HF_TOKEN"] = secrets.token_hex(16)
        for origin in (
            "http://huggingface.co",
            "https://huggingface.co.example.invalid",
        ):
            with self.subTest(origin=origin):
                self.fetch.return_value = Download(self.data)
                startup.open_model(origin + "/model").close()
                self.assertFalse(
                    self.fetch.call_args.args[0].has_header("Authorization")
                )

    def test_access_denial_hides_credentials_and_signatures(self) -> None:
        token = secrets.token_hex(16)
        os.environ["HF_TOKEN"] = token
        for code in (401, 403):
            with self.subTest(code=code):
                self.fetch.side_effect = HTTPError(
                    self.model.url + "?signature=private-url",
                    code,
                    token,
                    HTTPMessage(),
                    None,
                )
                self.assertEqual(startup.main(), 1)
                self.assertIn("HF_TOKEN", self.errors.getvalue())
                output = self.logs.getvalue() + self.errors.getvalue()
                self.assertNotIn(token, output)
                self.assertNotIn("private-url", output)
                self.assertEqual(list(self.cache.iterdir()), [])

    def test_unresolved_secret_mapping_fails_before_download(self) -> None:
        os.environ["HF_TOKEN"] = "{{ RUNPOD_SECRET_hf_token }}"
        self.assertEqual(startup.main(), 1)
        self.assertIn("HF_TOKEN", self.errors.getvalue())
        self.fetch.assert_not_called()

    def test_signing_key_cannot_be_sent_as_a_download_token(self) -> None:
        key = secrets.token_hex(32)
        os.environ["UNFINISHED_WORKER_KEY"] = key
        os.environ["HF_TOKEN"] = key
        self.assertEqual(startup.main(), 1)
        self.fetch.assert_not_called()
        self.assertIn("separate secrets", self.errors.getvalue())
        self.assertNotIn(key, self.logs.getvalue() + self.errors.getvalue())

    def test_direct_models_mount(self) -> None:
        self.root.mkdir()
        self.mounts.return_value = f"2 1 0:1 / {self.root} rw - volume"
        self.assertEqual(startup.main(), 0)
        self.assertFalse(self.root.is_symlink())
        self.assertFalse(self.local.is_symlink())
        self.assertEqual(next(self.cache.iterdir()).read_bytes(), self.data)
        self.assertEqual(self.local.read_bytes(), self.data)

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
        self.local.unlink()
        (damaged,) = self.cache.iterdir()
        damaged.write_bytes(b"x" * len(self.data))
        (self.cache / "partial").write_bytes(self.data[:2])
        self.fetch.return_value = Download(self.data)
        self.assertEqual(startup.main(), 0)
        self.assertEqual(self.fetch.call_count, 2)
        self.assertEqual(self.local.read_bytes(), self.data)
        self.assertEqual(damaged.read_bytes(), b"x" * len(self.data))

    def test_rejects_short_oversized_and_wrong_digest(self) -> None:
        for payload in (self.data[:-1], self.data + b"!", b"x" * len(self.data)):
            with self.subTest(payload=payload):
                self.fetch.return_value = Download(payload)
                self.assertEqual(startup.main(), 1)
                self.assertEqual(list(self.cache.iterdir()), [])
                self.assertFalse(self.local.exists())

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
        self.assertFalse(self.local.exists())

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
        self.assertFalse(self.local.exists())
