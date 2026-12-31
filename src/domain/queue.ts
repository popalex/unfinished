export const prints = [
  "Lakeside",
  "Wildflowers",
  "First snow",
  "Blue hour",
] as const;
export type Print = (typeof prints)[number];
export type Source = Print | number;

export type Message = {
  id: number;
  prompt: string;
  source: Source;
  edit?: string;
  result?: Print;
};

export type Queue = {
  messages: Message[];
  nextId: number;
  now: number;
  finish?: number;
};

export const emptyQueue: Queue = { messages: [], nextId: 1, now: 0 };
export const duration = 8000;

type Action =
  | { type: "send"; prompt: string; source: Source }
  | { type: "cancel"; id: number }
  | { type: "changeSource"; id: number; source: Print }
  | { type: "edit"; id: number; value: string }
  | { type: "save" | "discard"; id: number }
  | { type: "tick" };

export function sourcePrint(messages: Message[], source: Source) {
  return typeof source === "string"
    ? source
    : messages.find((m) => m.id === source)?.result;
}

export function missingSource(messages: Message[], source: Source) {
  return typeof source === "number" && !messages.some((m) => m.id === source);
}

function sample(prompt: string, source: Print): Print {
  if (/snow|winter/i.test(prompt)) return "First snow";
  if (/flower|spring/i.test(prompt)) return "Wildflowers";
  if (/night|moon|blue hour/i.test(prompt)) return "Blue hour";
  if (/lake|summer/i.test(prompt)) return "Lakeside";
  return prints[(prints.indexOf(source) + 1) % prints.length] ?? "Lakeside";
}

function advance(state: Queue, now: number): Queue {
  let { messages, finish } = state;
  for (const message of messages) {
    if (message.result) continue;
    const source = sourcePrint(messages, message.source);
    if (!source || message.edit !== undefined) {
      finish = undefined;
      break;
    }
    finish ??= now + duration;
    if (finish > now) break;
    const result = sample(message.prompt, source);
    messages = messages.map((m) =>
      m.id === message.id ? { ...m, result } : m,
    );
    finish += duration;
  }
  if (messages.every((m) => m.result)) finish = undefined;
  return { ...state, messages, finish, now };
}

export function reduceQueue(
  state: Queue,
  action: Action & { now: number },
): Queue {
  const { now } = action;
  const current = advance(state, now);
  if (action.type === "tick") return current;
  if (action.type === "send") {
    const prompt = action.prompt.trim();
    if (!prompt) return current;
    const id = current.nextId;
    return advance(
      {
        ...current,
        nextId: id + 1,
        messages: [...current.messages, { id, prompt, source: action.source }],
      },
      now,
    );
  }
  const message = current.messages.find((m) => m.id === action.id);
  if (!message || message.result) return current;
  const running =
    current.finish !== undefined &&
    current.messages.find((m) => !m.result) === message;
  if (action.type === "cancel") {
    return advance(
      {
        ...current,
        messages: current.messages.filter((m) => m !== message),
        finish: running ? undefined : current.finish,
      },
      now,
    );
  }
  if (running) return current;
  const updated = { ...message };
  switch (action.type) {
    case "edit":
      updated.edit = action.value;
      break;
    case "discard":
      delete updated.edit;
      break;
    case "save":
      if (!updated.edit?.trim()) return current;
      updated.prompt = updated.edit.trim();
      delete updated.edit;
      break;
    case "changeSource":
      updated.source = action.source;
      break;
  }
  return advance(
    {
      ...current,
      messages: current.messages.map((m) => (m === message ? updated : m)),
    },
    now,
  );
}

export function pendingJobs(queue: Queue) {
  let start = queue.finish;
  return queue.messages
    .filter((m) => !m.result)
    .map((message, index) => {
      const missing = missingSource(queue.messages, message.source);
      const editing = message.edit !== undefined;
      if (missing || editing) start = undefined;
      const running = index === 0 && start !== undefined;
      const seconds =
        start === undefined ? undefined : Math.ceil((start - queue.now) / 1000);
      if (!running && start !== undefined) start += duration;
      return { message, missing, running, seconds };
    });
}
