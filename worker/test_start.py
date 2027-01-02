import os
import secrets
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

# Stand in for the startup commands without downloading models or binding ports.
FAKE_PYTHON = """#!/bin/bash
set -eu
case "$*" in
  *torch.zeros*)
    [[ ! -v HF_TOKEN && ! -v UNFINISHED_WORKER_KEY ]]
    echo gpu >> "$LOG"
    [[ $MODE != no_gpu ]] || exit 17
    ;;
  "-I /unfinished/prepare_models.py")
    [[ -v HF_TOKEN && -v UNFINISHED_WORKER_KEY ]]
    echo models >> "$LOG"
    ;;
  "/comfyui/main.py --listen 127.0.0.1 "*)
    [[ ! -v HF_TOKEN && ! -v UNFINISHED_WORKER_KEY ]]
    [[ $MODE != broken ]] || exit 18
    until grep -qx handler "$LOG"; do sleep 0.05; done
    exit 19
    ;;
  *system_stats*)
    [[ ! -v HF_TOKEN && ! -v UNFINISHED_WORKER_KEY ]]
    if [[ $MODE == broken ]] || ! grep -qx waiting "$LOG"; then
      echo waiting >> "$LOG"
      exit 1
    fi
    echo ready >> "$LOG"
    ;;
  /handler.py)
    [[ ! -v HF_TOKEN && -v UNFINISHED_WORKER_KEY ]]
    echo handler >> "$LOG"
    exec sleep 8
    ;;
  *) exit 20 ;;
esac
"""


class StartupTests(unittest.TestCase):
    def launch(self, mode: str) -> tuple[int, list[str]]:
        root = Path(self.enterContext(TemporaryDirectory()))
        stub = root / "python"
        stub.write_text(FAKE_PYTHON)
        stub.chmod(0o700)
        log = root / "events"
        result = subprocess.run(
            ["bash", "start.sh"],
            env={
                "PATH": f"{root}:{os.environ['PATH']}",
                "UNFINISHED_WORKER_KEY": secrets.token_hex(32),
                "HF_TOKEN": secrets.token_hex(16),
                "LOG": str(log),
                "MODE": mode,
            },
            check=False,
            capture_output=True,
            timeout=6,
        )
        if mode == "delayed":
            output = result.stdout.decode()
            self.assertRegex(output, r"Startup GPU check elapsed=\d+s")
            self.assertRegex(output, r"Startup model setup elapsed=\d+s")
            self.assertRegex(output, r"Startup ComfyUI elapsed=\d+s total=\d+s")
        return result.returncode, log.read_text().splitlines()

    def test_bad_gpu_stops_before_download(self) -> None:
        self.assertEqual(self.launch("no_gpu"), (17, ["gpu"]))

    def test_broken_renderer_never_starts_handler(self) -> None:
        code, events = self.launch("broken")
        self.assertNotEqual(code, 0)
        self.assertNotIn("handler", events)

    def test_waits_for_readiness_and_stops_when_renderer_exits(self) -> None:
        code, events = self.launch("delayed")
        self.assertEqual(events, ["gpu", "models", "waiting", "ready", "handler"])
        self.assertEqual(code, 19)
