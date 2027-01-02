import { randomBytes } from "node:crypto";
import { expect, test, vi } from "vitest";
import { Runpod, type Send } from "../scripts/runpod/client";
import { klein } from "../scripts/runpod/klein";

const input = klein("Cabin", 42);
const config = {
  endpoint: "trial",
  apiKey: "fixture",
  workerKey: randomBytes(32).toString("hex"),
};
const id = "test-job-1";
const signal = new AbortController().signal;

test("refuses endpoint redirects through configuration", () => {
  for (const endpoint of [
    "",
    "../other",
    "secret.example/path",
    "https://example.org",
  ])
    expect(() => new Runpod({ ...config, endpoint })).toThrow("Check endpoint");
});

test("never repeats a submission or exposes transport errors", async () => {
  const send = vi
    .fn<Send>()
    .mockRejectedValue(new Error("sensitive transport error"));
  await expect(
    new Runpod(config, send).render(input, signal, vi.fn()),
  ).rejects.toThrow(
    /^Submission unconfirmed\. Check the Runpod queue before trying again\.$/,
  );
  expect(send).toHaveBeenCalledTimes(1);
  const body = send.mock.calls[0]?.[1].body;
  expect(body).not.toContain(config.workerKey);
  expect(body).not.toContain(config.apiKey);
  expect(body).toContain("signature");
  const headers = new Headers(send.mock.calls[0]?.[1].headers);
  expect(headers.get("authorization")).toBe(`Bearer ${config.apiKey}`);
  expect(send).toHaveBeenCalledWith(
    "https://api.runpod.ai/v2/trial/run",
    expect.objectContaining({
      method: "POST",
      redirect: "error",
    }),
  );
});

test.each(["FAILED", "TIMED_OUT", "CANCELLED"])(
  "stops on %s and never submits a retry",
  async (status) => {
    const send = vi
      .fn<Send>()
      .mockResolvedValueOnce(Response.json({ id }))
      .mockResolvedValueOnce(Response.json({ id, status, error: "private" }));
    await expect(
      new Runpod(config, send).render(input, signal, vi.fn()),
    ).rejects.toThrow(status);
    expect(send).toHaveBeenCalledTimes(2);
  },
);

test("cancels the accepted job when interrupted during submission", async () => {
  const stop = new AbortController();
  const send = vi
    .fn<Send>()
    .mockImplementationOnce(() => {
      stop.abort();
      return Promise.resolve(Response.json({ id }));
    })
    .mockResolvedValueOnce(Response.json({ id, status: "CANCELLED" }));
  const client = new Runpod(config, send);
  await expect(client.render(input, stop.signal, vi.fn())).rejects.toThrow(
    "Cancelled Runpod job",
  );
  await expect(client.render(input, stop.signal, vi.fn())).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith(
    `https://api.runpod.ai/v2/trial/cancel/${id}`,
    expect.objectContaining({ method: "POST" }),
  );
});

test("times out a stuck poll and cancels with a fresh signal", async () => {
  const send = vi
    .fn<Send>()
    .mockResolvedValueOnce(Response.json({ id }))
    .mockImplementationOnce(
      (_, options) =>
        new Promise((_, reject) =>
          options.signal?.addEventListener("abort", () =>
            reject(new Error("deadline")),
          ),
        ),
    )
    .mockResolvedValueOnce(Response.json({ status: "CANCELLED" }));
  let calls = 0;
  using timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const cancel = new AbortController();
    if (ms === 15000 && ++calls === 2) queueMicrotask(() => cancel.abort());
    return cancel.signal;
  });
  const result = new Runpod(config, send).render(input, signal, vi.fn());
  await expect(result).rejects.toThrow("Cancelled Runpod job");
  expect(timeout).toHaveBeenCalledWith(600000);
  expect(send.mock.calls[2]?.[1].signal?.aborted).toBe(false);
  expect(send).toHaveBeenCalledTimes(3);
});

test.each([
  { id: "wrong", status: "COMPLETED" },
  { id, status: "UNKNOWN" },
  { id, status: "IN_QUEUE", error: "private" },
])(
  "checks job identity and status and reports an unconfirmed cancellation",
  async (status) => {
    const send = vi
      .fn<Send>()
      .mockResolvedValueOnce(Response.json({ id }))
      .mockResolvedValueOnce(Response.json(status))
      .mockResolvedValueOnce(new Response("private", { status: 500 }));
    await expect(
      new Runpod(config, send).render(input, signal, vi.fn()),
    ).rejects.toThrow(`Cancellation unconfirmed. Check Runpod job ${id}.`);
    expect(send).toHaveBeenCalledTimes(3);
  },
);

test("rejects a response over the byte limit before parsing JSON", async () => {
  const send = vi
    .fn<Send>()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ id, pad: "x".repeat(9000000) })),
    );
  await expect(
    new Runpod(config, send).render(input, signal, vi.fn()),
  ).rejects.toThrow("Submission unconfirmed");
  expect(send).toHaveBeenCalledTimes(1);
});

test("requires a separate worker key before any submission", () => {
  for (const workerKey of ["", "invalid", config.workerKey]) {
    expect(
      () => new Runpod({ ...config, apiKey: config.workerKey, workerKey }),
    ).toThrow("workerKey");
  }
});
