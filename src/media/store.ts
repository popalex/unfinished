import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open, realpath, rename, unlink } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";

const collections = ["originals", "thumbnails"] as const;
type Collection = (typeof collections)[number];
const fileId =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export class MediaStore {
  readonly #root: string;

  constructor(root: string | undefined) {
    if (
      !root ||
      !isAbsolute(root) ||
      root === "/" ||
      root.includes("\0") ||
      resolve(root) !== root
    ) {
      throw new Error("Missing or invalid MEDIA_ROOT");
    }
    this.#root = root;
  }

  async #directory(name: Collection | "tmp") {
    const path = join(this.#root, name);
    if ((await realpath(path)) !== path)
      throw new Error("Unexpected media directory");
    return path;
  }

  async #path(collection: Collection, id: string) {
    if (
      !collections.includes(collection) ||
      typeof id !== "string" ||
      !fileId.test(id)
    ) {
      throw new Error("Invalid media reference");
    }
    return join(await this.#directory(collection), id);
  }

  async write(
    collection: Collection,
    data: Uint8Array | AsyncIterable<Uint8Array>,
  ) {
    const id = randomUUID();
    const destination = await this.#path(collection, id);
    const temporary = join(await this.#directory("tmp"), id);
    const file = await open(temporary, "wx", 0o600);
    try {
      try {
        await file.writeFile(data);
      } finally {
        await file.close();
      }
      await rename(temporary, destination);
      return id;
    } catch (error) {
      try {
        await unlink(temporary);
      } catch (cleanupError) {
        if ((cleanupError as NodeJS.ErrnoException).code !== "ENOENT") {
          throw new AggregateError(
            [error, cleanupError],
            "Media write and temporary file cleanup failed",
            { cause: cleanupError },
          );
        }
      }
      throw error;
    }
  }

  async read(collection: Collection, id: string) {
    const path = await this.#path(collection, id);
    const file = await open(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      if (!(await file.stat()).isFile()) throw new Error("Invalid media file");
      return await file.readFile();
    } finally {
      await file.close();
    }
  }

  async probe() {
    for (const collection of collections) {
      const id = await this.write(collection, Buffer.of(1));
      await unlink(await this.#path(collection, id));
    }
  }
}
