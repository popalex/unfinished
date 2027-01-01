"""Authenticate the exact UTF-8 bytes sent by the trial client."""

import hmac
import json
import re
import threading
import time
from typing import Any


class Guard:
    def __init__(self, value: str) -> None:
        if not re.fullmatch(r"[a-f0-9]{64}", value):
            raise ValueError("Missing or invalid UNFINISHED_WORKER_KEY")
        self._key = bytes.fromhex(value)
        self._used: dict[str, int] = {}
        self._lock = threading.Lock()

    def verify(self, envelope: object) -> dict[str, Any] | None:
        if not isinstance(envelope, dict):
            return None
        payload = envelope.get("payload")
        signature = envelope.get("signature")
        if not isinstance(payload, str) or len(payload) > 9_000_000:
            return None
        if not isinstance(signature, str) or not re.fullmatch(
            r"[a-f0-9]{64}", signature
        ):
            return None
        try:
            expected = hmac.digest(self._key, payload.encode("utf-8"), "sha256").hex()
            if not hmac.compare_digest(signature, expected):
                return None
            body = json.loads(payload)
        except (ValueError, RecursionError):
            return None
        if not isinstance(body, dict) or not isinstance(body.get("input"), dict):
            return None
        issued = body.get("issued")
        now = int(time.time())
        if type(issued) is not int or not now - 600 <= issued <= now + 30:
            return None
        with self._lock:
            self._used = {s: end for s, end in self._used.items() if end >= now}
            if signature in self._used:
                return None
            self._used[signature] = issued + 600
        data: dict[str, Any] = body["input"]
        return data
