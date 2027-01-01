import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createProbe } from "../src/health/probe";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("concurrent requests share one probe and reuse recent results", async () => {
  const run = vi.fn(async () => {});
  const check = createProbe("media", run);
  expect(await Promise.all([check(), check()])).toEqual([true, true]);
  await vi.advanceTimersByTimeAsync(2999);
  expect(await check()).toBe(true);
  expect(run).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(await check()).toBe(true);
  expect(run).toHaveBeenCalledTimes(2);
  expect(console.warn).not.toHaveBeenCalled();
});

test("caches failures, logs only the dependency and retries", async () => {
  const run = vi
    .fn(async () => {})
    .mockImplementationOnce(() => {
      throw new Error("sensitive connection details");
    });
  const check = createProbe("database", run);
  expect(await check()).toBe(false);
  expect(await check()).toBe(false);
  expect(console.warn).toHaveBeenCalledExactlyOnceWith(
    "Readiness check failed for database.",
  );
  await vi.advanceTimersByTimeAsync(3000);
  expect(await check()).toBe(true);
});

test("a timeout fails fast without piling up writes or accepting a late result", async () => {
  const pending = Promise.withResolvers<void>();
  const run = vi.fn(async () => {}).mockReturnValueOnce(pending.promise);
  const check = createProbe("media", run);
  const result = check();
  await vi.advanceTimersByTimeAsync(2000);
  expect(await result).toBe(false);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await check()).toBe(false);
  expect(run).toHaveBeenCalledTimes(1);
  pending.resolve();
  await vi.advanceTimersByTimeAsync(1);
  expect(await check()).toBe(false);
  await vi.advanceTimersByTimeAsync(3000);
  expect(await check()).toBe(true);
  expect(run).toHaveBeenCalledTimes(2);
});
