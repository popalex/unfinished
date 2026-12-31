import type { Dispatch } from "react";
import {
  pendingJobs,
  type Print,
  type Queue,
  type reduceQueue,
} from "../domain/queue";
import { Artwork } from "./prints";

type Props = {
  queue: Queue;
  selected: Print;
  dispatch: Dispatch<Parameters<typeof reduceQueue>[1]>;
  select: (p: Print) => void;
};

export function Messages({ queue, selected, dispatch, select }: Props) {
  const jobs = pendingJobs(queue);
  const completed = queue.messages.filter((m) => m.result);
  const latest = completed.at(-1);
  return (
    <>
      <p className="sr-only" role="status">
        {latest && `Sample ${latest.id} ready. ${latest.result}. `}
        {jobs.length > 0 &&
          `${jobs.length} pending. ${queue.finish ? "Rendering" : "Paused"}.`}
      </p>
      {latest && (
        <details className="results">
          <summary>
            {completed.length} ready · Latest sample{" "}
            <strong>{latest.result}</strong>
          </summary>
          {completed.map((m) => {
            const print = m.result;
            return (
              print && (
                <button key={m.id} onClick={() => select(print)}>
                  <Artwork name={print} thumbnail />
                  <span>
                    #{m.id} · {m.prompt}
                  </span>
                  <strong>{print}</strong>
                </button>
              )
            );
          })}
        </details>
      )}
      {jobs.length > 0 && (
        <ol className="jobs" aria-label="Render queue">
          {jobs.map(({ message, missing, running, seconds }, index) => {
            const { id, edit, prompt, source } = message;
            return (
              <li key={id}>
                <div className="row">
                  <strong>
                    {running
                      ? `Rendering · ${seconds}s left`
                      : missing
                        ? "Source canceled"
                        : edit !== undefined
                          ? "Editing · on hold"
                          : seconds === undefined
                            ? "Waiting"
                            : `Queued ${index} · starts in ${seconds}s`}
                  </strong>
                  <span>
                    #{id} on{" "}
                    {typeof source === "string" ? source : `#${source}`}
                  </span>
                  {!running && edit === undefined && (
                    <button
                      onClick={() =>
                        dispatch({
                          type: "edit",
                          id,
                          value: prompt,
                          now: Date.now(),
                        })
                      }
                    >
                      Edit
                    </button>
                  )}
                  <button
                    onClick={() =>
                      dispatch({ type: "cancel", id, now: Date.now() })
                    }
                  >
                    {running ? "Cancel" : "Remove"}
                  </button>
                </div>
                {edit === undefined ? (
                  <p>{prompt}</p>
                ) : (
                  <>
                    <textarea
                      aria-label="Edit queued message"
                      value={edit}
                      onChange={(e) =>
                        dispatch({
                          type: "edit",
                          id,
                          value: e.target.value,
                          now: Date.now(),
                        })
                      }
                    />
                    {!edit.trim() && (
                      <p role="alert">Write a message before saving.</p>
                    )}
                    <button
                      disabled={!edit.trim()}
                      onClick={() =>
                        dispatch({ type: "save", id, now: Date.now() })
                      }
                    >
                      Save
                    </button>
                    <button
                      onClick={() =>
                        dispatch({ type: "discard", id, now: Date.now() })
                      }
                    >
                      Discard changes
                    </button>
                  </>
                )}
                {missing && (
                  <button
                    onClick={() =>
                      dispatch({
                        type: "changeSource",
                        source: selected,
                        id,
                        now: Date.now(),
                      })
                    }
                  >
                    Use {selected} instead
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
