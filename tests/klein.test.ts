import { readFileSync } from "node:fs";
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

test("the pinned worker contains the models used in a one-image workflow", () => {
  const file = readFileSync("worker/Dockerfile", "utf8");
  const input = klein("A cabin", 42);
  expect(input).not.toHaveProperty("images");
  const graph = input.workflow;
  for (const [id, key] of [
    ["1", "unet_name"],
    ["2", "clip_name"],
    ["3", "vae_name"],
  ] as const)
    expect(file).toContain(`/${String(graph[id].inputs[key])}`);
  expect(graph["6"].inputs).toEqual({
    width: 1024,
    height: 1024,
    batch_size: 1,
  });
  expect(graph["7"].inputs.steps).toBe(4);
  expect(graph["9"].inputs.noise_seed).toBe(42);
  expect(graph["10"].inputs.positive).toEqual(["4", 0]);
  expect(graph).not.toHaveProperty("14");
});

test("edits use the decoded original as the only reference on both branches", async () => {
  const image = await sharp("public/samples/cabin-1.webp")
    .resize(size, size)
    .withMetadata()
    .png()
    .toBuffer();
  const original = await decodeImage(result(image));
  expect((await sharp(original).metadata()).exif).toBeUndefined();
  const edit = klein("Winter", 42, original);
  expect(edit.images).toEqual([
    {
      name: edit.workflow["14"]?.inputs.image,
      image: original.toString("base64"),
    },
  ]);
  expect(edit.workflow["10"].inputs).toMatchObject({
    positive: ["16", 0],
    negative: ["17", 0],
  });
  expect(edit.workflow["15"]?.inputs.pixels).toEqual(["14", 0]);
  for (const id of ["16", "17"] as const)
    expect(edit.workflow[id]?.inputs.latent).toEqual(["15", 0]);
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
