import hmac
import json
import secrets
import time
import unittest

from guard import Guard
from handler import protect


class GuardTests(unittest.TestCase):
    def setUp(self) -> None:
        self.key = secrets.token_bytes(32)
        self.guard = Guard(self.key.hex())

    def signed(self, offset: int = 0) -> dict[str, str]:
        body = {"issued": int(time.time()) + offset, "input": {"workflow": {}}}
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
        self.assertEqual(self.guard.verify(job), {"workflow": {}})
        self.assertIsNone(self.guard.verify(job))

    def test_only_authenticated_input_reaches_comfy(self) -> None:
        handle = protect(self.guard, lambda job: job)
        self.assertEqual(
            handle({"input": {"workflow": {}}}), {"error": "Unauthorized job"}
        )
        self.assertEqual(
            handle({"id": "trial", "input": self.signed(), "ignored": True}),
            {"id": "trial", "input": {"workflow": {}}},
        )
