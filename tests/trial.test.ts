import { randomBytes } from "node:crypto";
import { Runpod, type Send } from "../scripts/runpod/client";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { offlineClient } from "../scripts/runpod/offline";
import { runTrial } from "../scripts/runpod/trial";

async function temporary() {
  const root = await mkdtemp(join(tmpdir(), "trial-"));
  return {
    root,
    async [Symbol.asyncDispose]() {
      await rm(root, { recursive: true, force: true });
    },
  };
}

test("setup keeps the private key off stdout and preserves existing settings", async () => {
  await using home = await temporary();
  const setup = () =>
    spawnSync("./scripts/setup-runpod.sh", [], {
      encoding: "utf8",
      env: { ...process.env, HOME: home.root },
    });
  const first = setup();
  expect(first.status).toBe(0);
  const file = join(home.root, ".config/unfinished/runpod.json");
  const config = await readFile(file, "utf8");
  expect(JSON.parse(config)).toEqual({
    endpoint: "",
    apiKey: "",
    workerKey: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
  });
  expect((await stat(file)).mode & 0o777).toBe(0o600);
  expect(first.stdout + first.stderr).not.toMatch(/[0-9a-f]{64}/);
  expect(setup().status).toBe(0);
  expect(await readFile(file, "utf8")).toEqual(config);
});

test("live submission requires confirmation before reading credentials", async () => {
  await using home = await temporary();
  const result = spawnSync("./scripts/runpod-trial.sh", ["live", "unused"], {
    encoding: "utf8",
    env: {
      NODE_ENV: "test",
      HOME: home.root,
      PATH: process.env.PATH,
      TRIAL: "trial",
    },
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("CONFIRM");
});

test("saving the original survives cancellation and a duplicate trial cannot bill again", async () => {
  await using dir = await temporary();
  const client = offlineClient();
  const render = vi.spyOn(client, "render");
  const abort = new AbortController();
  const trial = (name: string) =>
    runTrial(client, dir.root, name, abort.signal, (message) => {
      if (message.startsWith("generate.png saved")) abort.abort();
    });
  await expect(trial("../escape")).rejects.toThrow("trial name");
  await expect(trial("one")).rejects.toThrow();
  const image = join(dir.root, "one/generate.png");
  expect((await stat(image)).mode & 0o777).toEqual(0o600);
  expect(
    JSON.parse(await readFile(join(dir.root, "one/generate.json"), "utf8")),
  ).toMatchObject({ id: "offline-1", step: "generate" });
  await expect(stat(join(dir.root, "one/edit.png"))).rejects.toMatchObject({
    code: "ENOENT",
  });
  expect(render).toHaveBeenCalledTimes(1);
  render.mockClear();
  await expect(trial("one")).rejects.toThrow("previous attempts");
  expect(render).not.toHaveBeenCalled();
});

test("records an accepted job privately before a stalled first poll", async () => {
  await using dir = await temporary();
  const controller = new AbortController();
  const polling = Promise.withResolvers<void>();
  const id = "job-1";
  const send = vi
    .fn<Send>()
    .mockResolvedValueOnce(Response.json({ id }))
    .mockImplementationOnce((_, options) => {
      polling.resolve();
      return new Promise((_, reject) =>
        options.signal?.addEventListener("abort", () =>
          reject(new Error("stopped")),
        ),
      );
    })
    .mockResolvedValueOnce(Response.json({ id, status: "CANCELLED" }));
  const client = new Runpod(
    {
      endpoint: "trial",
      apiKey: "fixture",
      workerKey: randomBytes(32).toString("hex"),
    },
    send,
  );
  const path = join(dir.root, "job/generate.job");
  const trial = runTrial(client, dir.root, "job", controller.signal, vi.fn());
  await Promise.race([polling.promise, trial]);
  try {
    expect(await readFile(path, "utf8")).toBe(id + "\n");
    expect((await stat(path)).mode & 0o777).toBe(0o600);
  } finally {
    controller.abort();
    await expect(trial).rejects.toThrow("Cancelled Runpod job");
  }
  expect(await readFile(path, "utf8")).toBe(id + "\n");
  expect(send).toHaveBeenCalledTimes(3);
});
