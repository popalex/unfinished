import { useEffect, useState } from "react";
import { saveTheme } from "../app/actions";

type Mode = "light" | "dark";

export function Theme() {
  const [mode, setMode] = useState<Mode>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function apply(choice: Mode) {
    setSaving(true);
    setFailed(false);
    delete document.documentElement.dataset.followDevice;
    document.documentElement.dataset.theme = choice;
    setMode(choice);
    try {
      setFailed(!(await saveTheme(choice)));
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    function sync() {
      setMode(
        document.documentElement.dataset.theme === "dark" ? "dark" : "light",
      );
    }
    sync();
    function followDevice() {
      if (!document.documentElement.dataset.followDevice) return;
      document.documentElement.dataset.theme = media.matches ? "dark" : "light";
      sync();
    }
    media.addEventListener("change", followDevice);
    return () => media.removeEventListener("change", followDevice);
  }, []);
  const next = mode === "dark" ? "light" : "dark";
  return (
    <>
      <button
        aria-label={`Use ${next} mode`}
        className="theme"
        disabled={saving || !mode}
        aria-busy={saving}
        onClick={() => void apply(next)}
      >
        <svg
          aria-hidden="true"
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        >
          {next === "dark" ? (
            <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z" />
          ) : (
            <>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1" />
            </>
          )}
        </svg>
      </button>
      {failed && mode && (
        <div role="alert" className="save-error">
          Theme changed here, but saving failed.{" "}
          <button onClick={() => void apply(mode)}>Retry</button>
        </div>
      )}
    </>
  );
}
