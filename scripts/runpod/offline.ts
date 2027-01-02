import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import sharp from "sharp";
import { z } from "zod";
import { Runpod, type Send } from "./client.ts";
import { size } from "./klein.ts";

const request = z.object({
  input: z.object({
    operation: z.enum(["generate", "edit"]),
    reference: z.string().optional(),
  }),
});

export function offlineClient() {
  let submitted = 0;
  let polls = 0;
  let first: Buffer | undefined;
  const send: Send = async (url, options) => {
    const base = "https://api.runpod.ai/v2/offline";
    if (url === `${base}/run`) {
      assert.equal(options.method, "POST");
      assert.ok(typeof options.body === "string");
      const envelope = z
        .object({
          input: z.object({ payload: z.string(), signature: z.string() }),
          policy: z.object({
            executionTimeout: z.literal(300000),
            ttl: z.literal(600000),
          }),
        })
        .parse(JSON.parse(options.body));
      const { input } = request.parse(JSON.parse(envelope.input.payload));
      assert.ok(++submitted <= 2);
      if (submitted === 1) {
        assert.equal(input.operation, "generate");
        assert.equal(input.reference, undefined);
      } else {
        assert.equal(input.operation, "edit");
        assert.ok(first && input.reference);
        assert.ok(Buffer.from(input.reference, "base64").equals(first));
      }
      polls = 0;
      return Response.json({ id: `offline-${submitted}`, status: "IN_QUEUE" });
    }
    const id = `offline-${submitted}`;
    assert.equal(url, `${base}/status/${id}`);
    assert.equal(options.method, "GET");
    if (polls++ === 0) return Response.json({ id, status: "IN_PROGRESS" });
    const png = await sharp(`public/samples/cabin-${submitted}.webp`)
      .resize(size, size)
      .png()
      .toBuffer();
    if (submitted === 1) first = png;
    return Response.json({
      id,
      status: "COMPLETED",
      output: { images: [{ type: "base64", data: png.toString("base64") }] },
    });
  };
  return new Runpod(
    {
      endpoint: "offline",
      apiKey: "offline",
      workerKey: randomBytes(32).toString("hex"),
    },
    send,
  );
}
