import { writeFileSync } from "node:fs";
import { link, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { MediaStore } from "../../src/media/store.ts";
import { type Runpod, TrialError } from "./client.ts";
import { klein } from "./klein.ts";

const prompts = {
  generate:
    "A summer photograph of a single timber cabin with a bright red front door beside a mountain lake. A canoe lies on the shore. Clear afternoon light.",
  edit: "Make it winter. Cover the roof and shore with snow. Keep the red door, the canoe, and the original camera position.",
};

export async function runTrial(
  client: Runpod,
  root: string,
  name: string,
  signal: AbortSignal,
  log: (message: string) => void,
) {
  if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(name))
    throw new TrialError("Use a short lowercase trial name");
  const directory = join(root, name);
  // Claim the name before submitting anything, even across concurrent runs.
  try {
    await mkdir(directory, { mode: 0o700 });
  } catch {
    throw new TrialError(
      "Cannot create trial directory. Check permissions and previous attempts.",
    );
  }
  for (const folder of ["originals", "thumbnails", "tmp"])
    await mkdir(join(directory, folder), { mode: 0o700 });
  const store = new MediaStore(directory);
  await store.probe();

  let reference: Buffer | undefined;
  for (const step of ["generate", "edit"] as const) {
    signal.throwIfAborted();
    const started = performance.now();
    const seed = 87219;
    const input = klein(prompts[step], seed, reference);
    log(`${step} submitting`);
    const { image, ...timings } = await client.render(
      input,
      signal,
      (id, status) => {
        if (status === "ACCEPTED") {
          writeFileSync(join(directory, `${step}.job`), id + "\n", {
            mode: 0o600,
            flag: "wx",
            flush: true,
          });
        }
        const elapsed = Math.floor((performance.now() - started) / 1000);
        log(`${step} ${id} ${status} ${elapsed}s`);
      },
    );
    const file = await store.write("originals", image);
    await link(
      join(directory, "originals", file),
      join(directory, `${step}.png`),
    );
    const totalMs = Math.round(performance.now() - started);
    await writeFile(
      join(directory, `${step}.json`),
      JSON.stringify({ step, seed, file, ...timings, totalMs }, null, 2) + "\n",
      { flag: "wx", mode: 0o600 },
    );
    log(`${step}.png saved in ${totalMs} ms`);
    if (step === "generate") reference = await store.read("originals", file);
  }
}
