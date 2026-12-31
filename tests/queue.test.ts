import { expect, test } from "vitest";
import {
  duration,
  emptyQueue,
  pendingJobs,
  reduceQueue,
  type Queue,
  type Source,
} from "../src/domain/queue";

function send(queue: Queue, prompt: string, source: Source, now = 0) {
  return reduceQueue(queue, { type: "send", prompt, source, now });
}

const first = send(emptyQueue, "Night", "Lakeside");
const pair = send(first, "Spring", 1);
const three = send(pair, "Snow", 2);

test("rejects a blank message without spending a queue position", () => {
  expect(send(emptyQueue, "   ", "Lakeside")).toEqual(emptyQueue);
});

test("tracks wait times and catches up after the browser sleeps", () => {
  expect(pendingJobs(three).map((j) => j.seconds)).toEqual([8, 8, 16]);
  const later = reduceQueue(three, { type: "tick", now: duration + 3000 });
  expect(pendingJobs(later).map((j) => j.seconds)).toEqual([5, 5]);
  const done = reduceQueue(three, { type: "tick", now: duration * 4 });
  expect(done.messages.map((m) => m.result)).toEqual([
    "Blue hour",
    "Wildflowers",
    "First snow",
  ]);
  expect(done.finish).toBeUndefined();
  expect(send(done, "again", 1, 50000).finish).toBe(58000);
});

test("holds an unfinished edit and leaves later messages in order", () => {
  const edited = reduceQueue(three, {
    type: "edit",
    id: 2,
    value: " lake ",
    now: 20,
  });
  const held = reduceQueue(edited, { type: "tick", now: 20000 });
  expect(held.finish).toBeUndefined();
  expect(pendingJobs(held).map((j) => j.seconds)).toEqual([
    undefined,
    undefined,
  ]);
  const saved = reduceQueue(held, { type: "save", id: 2, now: 21000 });
  expect(saved.messages[1]?.prompt).toBe("lake");
  expect(saved.finish).toBe(29000);
});

test("cancelling never redirects a dependent edit to another image", () => {
  const stopped = reduceQueue(three, { type: "cancel", id: 1, now: 2000 });
  expect(pendingJobs(stopped)[0]?.missing).toBe(true);
  expect(stopped.finish).toBeUndefined();
  const fixed = reduceQueue(stopped, {
    type: "changeSource",
    source: "First snow",
    id: 2,
    now: 4000,
  });
  expect(fixed.finish).toBe(12000);
  expect(fixed.nextId).toBe(4);
});

test("starts an independent edit immediately after cancellation", () => {
  const queue = send(first, "Snow", "Lakeside");
  expect(reduceQueue(queue, { type: "cancel", id: 1, now: 2000 }).finish).toBe(
    10000,
  );
});

test("an edit at the start boundary cannot alter an active prompt", () => {
  const updated = reduceQueue(pair, {
    type: "edit",
    id: 2,
    value: "night",
    now: duration,
  });
  expect(updated.messages[1]?.edit).toBeUndefined();
  expect(updated.messages[1]?.prompt).toBe("Spring");
});
