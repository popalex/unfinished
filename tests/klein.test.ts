import sharp from "sharp";
import { expect, test } from "vitest";
import { decodeImage, klein, size } from "../scripts/runpod/klein";

function result(bytes: Buffer) {
  return {
    images: [
      {
        type: "base64",
        data: bytes.toString("base64"),
        filename: "../../ignore",
      },
    ],
  };
}

test("only the prompt and seed travel with generation", () => {
  expect(klein("A cabin", 42)).toEqual({
    operation: "generate",
    prompt: "A cabin",
    seed: 42,
  });
});

test("edits use the decoded original as the only reference", async () => {
  const image = await sharp("public/samples/cabin-1.webp")
    .resize(size, size)
    .withMetadata()
    .png()
    .toBuffer();
  const original = await decodeImage(result(image));
  expect((await sharp(original).metadata()).exif).toBeUndefined();
  const edit = klein("Winter", 42, original);
  expect(edit).toEqual({
    operation: "edit",
    prompt: "Winter",
    seed: 42,
    reference: original.toString("base64"),
  });
});

test("rejects malformed or oversized jobs and unsupported worker responses", async () => {
  expect(() => klein(" ", 1)).toThrow();
  expect(() => klein("test", -1)).toThrow();
  expect(() => klein("test", 0, Buffer.alloc(7 * 1024 * 1024))).toThrow();
  const png = await sharp("public/samples/cabin-1.webp")
    .resize(32)
    .png()
    .toBuffer();
  for (const output of [
    result(png),
    result(Buffer.of(0)),
    { images: [{ type: "base64", data: "invalid!" }] },
    { images: [{ type: "s3_url", data: "https://example.invalid" }] },
    { images: [] },
    { images: Array(2).fill(result(png).images[0]) },
  ])
    await expect(decodeImage(output)).rejects.toThrow();
});
