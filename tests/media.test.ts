import { randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { MediaStore } from "../src/media/store";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "media-"));
  for (const name of ["originals", "thumbnails", "tmp"])
    await mkdir(join(root, name));
  const store = new MediaStore(root);
  return {
    root,
    store,
    async [Symbol.asyncDispose]() {
      await rm(root, { recursive: true, force: true });
    },
  };
}

test.each([undefined, "", "/", "relative", "/tmp/../secret", "/secret\0file"])(
  "invalid storage configuration names the field without exposing paths",
  (root) =>
    expect(() => new MediaStore(root)).toThrow(
      /^Missing or invalid MEDIA_ROOT$/,
    ),
);

test("allocates separate private files and leaves no probe data", async () => {
  await using media = await fixture();
  const { root, store } = media;
  const bytes = Buffer.from([0, 1, 128, 255]);
  const [first, second, thumb] = await Promise.all([
    store.write("originals", bytes),
    store.write("originals", bytes),
    store.write("thumbnails", Buffer.of(1)),
  ]);
  expect(first).not.toBe(second);
  await store.probe();
  expect(await store.read("originals", first)).toEqual(bytes);
  expect(await store.read("thumbnails", thumb)).toEqual(Buffer.of(1));
  await expect(store.read("originals", thumb)).rejects.toMatchObject({
    code: "ENOENT",
  });
  expect((await stat(join(root, "originals", first))).mode & 0o777).toBe(0o600);
  expect((await readdir(join(root, "originals"))).sort()).toEqual(
    [first, second].sort(),
  );
  expect(await readdir(join(root, "thumbnails"))).toEqual([thumb]);
  expect(await readdir(join(root, "tmp"))).toEqual([]);
});

test("rejects filenames, paths, unknown collections and symlinks", async () => {
  await using media = await fixture();
  const { root, store } = media;
  const id = randomUUID();
  for (const name of [
    "",
    "..",
    "../" + id,
    "/tmp/" + id,
    id + ".png",
    id + "\0",
    id + "\n",
  ]) {
    await expect(store.read("originals", name)).rejects.toThrow(
      "Invalid media reference",
    );
  }
  await expect(store.read("../tmp" as "originals", id)).rejects.toThrow(
    "Invalid media reference",
  );
  await writeFile(join(root, "private"), "private");
  await symlink("../private", join(root, "originals", id));
  await expect(store.read("originals", id)).rejects.toMatchObject({
    code: "ELOOP",
  });
  await rename(join(root, "thumbnails"), join(root, "other"));
  await symlink("other", join(root, "thumbnails"));
  await expect(store.write("thumbnails", Buffer.of(0))).rejects.toThrow(
    "Unexpected media directory",
  );
  await expect(store.read("thumbnails", id)).rejects.toThrow(
    "Unexpected media directory",
  );
});

test("an interrupted stream never exposes a partial original", async () => {
  await using media = await fixture();
  const { root, store } = media;
  async function* interrupted() {
    yield Buffer.from("first part");
    expect(await readdir(join(root, "tmp"))).toHaveLength(1);
    expect(await readdir(join(root, "originals"))).toEqual([]);
    throw new Error("Interrupted");
  }
  await expect(store.write("originals", interrupted())).rejects.toThrow(
    "Interrupted",
  );
  expect(await readdir(join(root, "tmp"))).toEqual([]);
  expect(await readdir(join(root, "originals"))).toEqual([]);
});

test("cleans up a completed temporary file if the final move fails", async () => {
  await using media = await fixture();
  const { root, store } = media;
  async function* removeTarget() {
    yield Buffer.of(1);
    await rm(join(root, "thumbnails"), { recursive: true });
  }
  await expect(store.write("thumbnails", removeTarget())).rejects.toMatchObject(
    { code: "ENOENT" },
  );
  expect(await readdir(join(root, "tmp"))).toEqual([]);
});

test.each(["missing", "directory"])(
  "preserves the write error when the temporary file is %s",
  async (replacement) => {
    await using media = await fixture();
    const failure = new Error("Stream interrupted");
    async function* interrupted() {
      yield Buffer.of(1);
      const tmp = join(media.root, "tmp");
      const [id] = await readdir(tmp);
      if (!id) throw new Error("Expected a temporary file");
      const path = join(tmp, id);
      await rm(path);
      if (replacement === "directory") await mkdir(path);
      throw failure;
    }

    const write = media.store.write("originals", interrupted());
    if (replacement === "missing") {
      await expect(write).rejects.toBe(failure);
    } else {
      await expect(write).rejects.toMatchObject({
        name: "AggregateError",
        cause: { code: "EISDIR" },
        errors: [failure, { code: "EISDIR" }],
      });
    }
    expect(await readdir(join(media.root, "originals"))).toEqual([]);
  },
);
