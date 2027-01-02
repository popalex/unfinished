import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { sign } from "./sign.ts";
import { decodeImage, type klein } from "./klein.ts";

export type Send = (url: string, options: RequestInit) => Promise<Response>;
export class TrialError extends Error {}

const job = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
});
const result = job.extend({
  status: z.enum([
    "IN_QUEUE",
    "IN_PROGRESS",
    "COMPLETED",
    "FAILED",
    "CANCELLED",
    "TIMED_OUT",
  ]),
  delayTime: z.int().nonnegative().optional(),
  executionTime: z.int().nonnegative().optional(),
  output: z.unknown().optional(),
  error: z.unknown().optional(),
});
const settings = z.strictObject({
  endpoint: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  workerKey: z.string().regex(/^[a-f0-9]{64}$/),
  apiKey: z.string().regex(/^[!-~]{1,512}$/),
});

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new TrialError("Runpod request failed");
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > 9_000_000) throw new TrialError("Runpod response too large");
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

export class Runpod {
  readonly #url: string;
  readonly #key: string;
  readonly #workerKey: Buffer;
  readonly #send: Send;

  constructor(config: unknown, send: Send = fetch) {
    const parsed = settings.safeParse(config);
    if (!parsed.success || parsed.data.apiKey === parsed.data.workerKey)
      throw new TrialError("Check endpoint, apiKey and workerKey");
    this.#workerKey = Buffer.from(parsed.data.workerKey, "hex");
    this.#url = `https://api.runpod.ai/v2/${parsed.data.endpoint}`;
    this.#key = parsed.data.apiKey;
    this.#send = send;
  }

  async #request(path: string, body?: string, signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(15000);
    const response = await this.#send(`${this.#url}/${path}`, {
      method: path.startsWith("status/") ? "GET" : "POST",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${this.#key}`,
        "Content-Type": "application/json",
      },
      body,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    return readJson(response);
  }

  async render(
    input: ReturnType<typeof klein>,
    signal: AbortSignal,
    progress: (id: string, stage: string) => void,
  ) {
    const body = JSON.stringify({
      input: sign(input, this.#workerKey),
      policy: { executionTimeout: 300000, ttl: 600000 },
    });
    if (Buffer.byteLength(body) > 9_000_000)
      throw new TrialError("Runpod request too large");
    signal.throwIfAborted();
    const started = performance.now();
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(600000)]);
    let id: string;
    try {
      // Wait for the ID even on Ctrl+C so the worker can be cancelled.
      id = job.parse(await this.#request("run", body)).id;
    } catch {
      throw new TrialError(
        "Submission unconfirmed. Check the Runpod queue before trying again.",
      );
    }

    let completed;
    try {
      progress(id, "ACCEPTED");
      let pause = 500;
      for (;;) {
        deadline.throwIfAborted();
        const status = result.parse(
          await this.#request(`status/${id}`, undefined, deadline),
        );
        if (status.id !== id) throw new TrialError("Unexpected job ID");
        if (
          status.error != null &&
          status.status !== "FAILED" &&
          status.status !== "CANCELLED" &&
          status.status !== "TIMED_OUT"
        )
          throw new TrialError("Unexpected job error");
        progress(id, status.status);
        if (status.status !== "IN_QUEUE" && status.status !== "IN_PROGRESS") {
          completed = status;
          break;
        }
        await wait(pause, undefined, { signal: deadline });
        pause = Math.min(5000, pause * 2);
      }
    } catch {
      try {
        const cancellation = await this.#request(`cancel/${id}`);
        z.object({
          status: z.literal("CANCELLED"),
          id: z.literal(id).optional(),
        }).parse(cancellation);
      } catch {
        throw new TrialError(
          `Cancellation unconfirmed. Check Runpod job ${id}.`,
        );
      }
      throw new TrialError(`Stopped polling. Cancelled Runpod job ${id}.`);
    }

    if (completed.status !== "COMPLETED")
      throw new TrialError(`Job ${id} ended with ${completed.status}.`);
    const wallMs = Math.round(performance.now() - started);
    const image = await decodeImage(completed.output).catch(() => {
      throw new TrialError(`Job ${id} returned an invalid image.`);
    });
    return {
      image,
      id,
      wallMs,
      delayMs: completed.delayTime,
      executionMs: completed.executionTime,
    };
  }
}
