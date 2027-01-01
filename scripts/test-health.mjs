import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const expected = Number(process.argv[2]);
const original = process.argv[3];
const endpoint = "http://127.0.0.1:3000";
const signal = AbortSignal.timeout(20000);
if (original) {
  const response = await fetch(`${endpoint}/media/originals/${original}`, {
    signal,
  });
  assert.equal(response.status, 404);
}

async function check(route) {
  const response = await fetch(`${endpoint}/api/health/${route}`, { signal });
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  assert.ok(response.status === 200 || response.status === 503);
  assert.deepEqual(await response.json(), {
    status: response.status === 200 ? "ok" : "unavailable",
  });
  return response.status;
}

for (;;) {
  assert.equal(await check("live"), 200);
  if ((await check("ready")) === expected) break;
  await delay(500, undefined, { signal });
}
console.log(`Live 200, ready ${expected}`);
