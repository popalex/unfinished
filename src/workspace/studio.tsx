"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import {
  emptyQueue,
  prints,
  reduceQueue,
  sourcePrint,
  missingSource,
  type Source,
  type Print,
} from "../domain/queue";
import { Messages } from "./messages";
import { Artwork, Palette, PrintList } from "./prints";
import { Theme } from "./theme";

const views = ["Chat", "Lightbox", "Palette"] as const;
type View = (typeof views)[number];

export function Studio() {
  const [view, setView] = useState<View>("Chat");
  const [target, setSource] = useState<Source>("First snow");
  const [preview, setPreview] = useState<Print>("First snow");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(false);
  const [queue, dispatch] = useReducer(reduceQueue, emptyQueue);
  const input = useRef<HTMLTextAreaElement>(null);
  const last = queue.messages.at(-1);
  const lostTarget = missingSource(queue.messages, target);
  const missing = lostTarget && draft.length > 0;
  const source = lostTarget && !missing ? (last?.id ?? preview) : target;
  const selected = sourcePrint(queue.messages, source) ?? preview;
  function pin(print: Print) {
    setSource(print);
    setPreview(print);
  }
  const busy = last && !last.result;
  useEffect(() => {
    if (queue.finish === undefined) return;
    const timer = setInterval(
      () => dispatch({ type: "tick", now: Date.now() }),
      250,
    );
    return () => clearInterval(timer);
  }, [queue.finish]);

  function update(text: string) {
    if (!draft && text) setSource(source);
    setDraft(text);
    setError(false);
  }

  return (
    <main data-view={view}>
      <header>
        <span className="brand">
          <svg
            aria-hidden="true"
            width="28"
            height="28"
            viewBox="0 0 32 32"
            fill="currentColor"
          >
            <path d="M2 3h7v14a6 6 0 0 0 12 0v-4h7v4a13 13 0 0 1-26 0Z" />
            <path fill="var(--chip)" d="m22 1 7 1.5-1.5 7-7-1.5Z" />
          </svg>
          <span>Unfinished</span>
        </span>
        <nav aria-label="Workspace">
          {views.map((name, index) => (
            <button
              key={name}
              aria-pressed={name === view}
              onClick={() => setView(name)}
              onKeyDown={(event) => {
                if (!["ArrowRight", "ArrowLeft"].includes(event.key)) return;
                event.preventDefault();
                const next =
                  (index +
                    (event.key === "ArrowRight" ? 1 : -1) +
                    views.length) %
                  views.length;
                const choice = views[next];
                if (choice) setView(choice);
                event.currentTarget.parentElement
                  ?.querySelectorAll("button")
                  .item(next)
                  ?.focus();
              }}
            >
              {name}
            </button>
          ))}
        </nav>
        <Theme />
      </header>
      <div className="desk">
        {view === "Chat" && (
          <aside>
            <h2>Image chat</h2>
            <p>Conversation</p>
            <strong>Cabin studies</strong>
            <p>Images</p>
            <PrintList sidebar selected={selected} select={pin} />
          </aside>
        )}
        <div className="workspace">
          <div className="scene">
            <div className="art">
              <div className="heading">
                <h1>Cabin studies</h1>
                <a
                  href={`/samples/cabin-${prints.indexOf(selected) + 1}.webp`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open {selected} ↗
                </a>
              </div>
              {view === "Chat" ? (
                <>
                  <p className="bubble">
                    Draw four versions of a red cabin in the Alps. Give each a
                    different season or time of day. Make them feel like vintage
                    travel prints.
                  </p>
                  <p className="reply">
                    Here are four prints. Pick one to edit.
                  </p>
                </>
              ) : (
                <div className="focus">
                  <Artwork name={selected} />
                </div>
              )}
              <PrintList selected={selected} select={pin} />
            </div>
            {view === "Palette" && (
              <Palette
                add={(text) => {
                  update([draft.trim(), text].filter(Boolean).join(", "));
                  input.current?.focus();
                }}
              />
            )}
          </div>
          <section className="compose" aria-label="Messages">
            <Messages
              queue={queue}
              dispatch={dispatch}
              selected={selected}
              select={pin}
            />
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!draft.trim()) setError(true);
                else if (!missing) {
                  dispatch({
                    type: "send",
                    prompt: draft,
                    source,
                    now: Date.now(),
                  });
                  update("");
                  setPreview(selected);
                  setSource(queue.nextId);
                }
                input.current?.focus();
              }}
            >
              <div className="source">
                <Artwork name={selected} thumbnail />
                <select
                  aria-label="Edit source"
                  value={
                    missing
                      ? "missing"
                      : typeof source === "string"
                        ? source
                        : "latest"
                  }
                  onChange={(event) =>
                    setSource(
                      prints.find((name) => name === event.target.value) ??
                        last?.id ??
                        selected,
                    )
                  }
                >
                  {missing && (
                    <option value="missing" disabled>
                      Choose a new source
                    </option>
                  )}
                  {last && (
                    <option value="latest">
                      Use result #{last.id}
                      {last.result ? ` · ${last.result}` : " when ready"}
                    </option>
                  )}
                  {prints.map((name) => (
                    <option key={name} value={name}>
                      Edit {name}
                    </option>
                  ))}
                </select>
              </div>
              {missing && (
                <p role="alert">
                  Source canceled. Pick another image for this draft.
                </p>
              )}
              <textarea
                aria-label="Message"
                ref={input}
                rows={2}
                placeholder={
                  busy
                    ? "Add a follow-up while this renders…"
                    : "Try “Bring back the wildflowers and spring light”"
                }
                value={draft}
                aria-invalid={error || missing}
                onChange={(e) => update(e.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              {error && <p role="alert">Write a message before sending.</p>}
              <footer>
                <span>
                  8s demo ·{" "}
                  {busy
                    ? `${queue.messages.filter((m) => !m.result).length} pending`
                    : "Sample prints · No GPU"}
                </span>
                <button type="submit">
                  {busy ? "Queue" : "Send"} <span aria-hidden="true">↑</span>
                </button>
              </footer>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
