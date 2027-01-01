import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { MediaStore } from "../src/media/store.ts";

const [, , action, original, thumbnail] = process.argv;
const uid = process.getuid?.();
assert.ok(uid);
for (const directory of ["originals", "thumbnails", "tmp"]) {
  const info = await stat(`/media/${directory}`);
  assert.equal(info.uid, uid);
  assert.equal(info.mode & 0o777, 0o700);
}

const store = new MediaStore("/media");
const image = await readFile("public/samples/cabin-1.webp");
const preview = Buffer.of(1, 0, 255);
if (action === "write") {
  await assert.rejects(
    store.read("originals", "../tmp"),
    /Invalid media reference/,
  );
  async function* interrupted() {
    yield (await readFile("public/samples/cabin-2.webp")).subarray(0, 100);
    throw new Error("Interrupted");
  }
  await assert.rejects(store.write("originals", interrupted()), /Interrupted/);
  console.log(
    await store.write("originals", image),
    await store.write("thumbnails", preview),
  );
} else {
  assert.equal(action, "read");
  assert.ok(original && thumbnail);
  assert.ok((await store.read("originals", original)).equals(image));
  assert.ok((await store.read("thumbnails", thumbnail)).equals(preview));
}
