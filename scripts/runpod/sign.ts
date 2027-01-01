import { createHmac, randomUUID } from "node:crypto";

export function sign(input: unknown, key: Buffer) {
  const payload = JSON.stringify({
    nonce: randomUUID(),
    issued: Math.floor(Date.now() / 1000),
    input,
  });
  const signature = createHmac("sha256", key).update(payload).digest("hex");
  return { payload, signature };
}
