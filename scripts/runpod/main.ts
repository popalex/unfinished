import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Runpod, TrialError } from "./client.ts";
import { offlineClient } from "./offline.ts";
import { runTrial } from "./trial.ts";

const stop = new AbortController();
process.once("SIGINT", () => stop.abort());
process.once("SIGTERM", () => stop.abort());

function setup() {
  if (process.argv[2] === "offline") {
    console.log(
      "Offline rehearsal with two sample prints. No inference or billing.",
    );
    return { client: offlineClient(), name: `offline-${randomUUID()}` };
  }
  if (
    process.argv[2] !== "live" ||
    process.env.CONFIRM !== "two-paid-jobs" ||
    !process.env.TRIAL
  )
    throw new TrialError(
      "Live trial requires CONFIRM=two-paid-jobs and TRIAL.",
    );
  const config: unknown = JSON.parse(readFileSync(0, "utf8"));
  return { client: new Runpod(config), name: process.env.TRIAL };
}

try {
  const { client, name } = setup();
  await runTrial(client, "/results", name, stop.signal, console.log);
  console.log(`Results in data/runpod/${name}/`);
} catch (error) {
  console.error(
    error instanceof TrialError
      ? error.message
      : "Trial stopped. Check settings and saved results before retrying.",
  );
  process.exitCode = 1;
}
