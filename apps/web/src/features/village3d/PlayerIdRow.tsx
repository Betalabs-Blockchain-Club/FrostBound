import { useEffect, useRef, useState } from "react";

/** Copies text. The clipboard API needs a secure page; the fallback does not. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the older route (permission denied, insecure page).
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    return done;
  } catch {
    return false;
  }
}

/**
 * The player's public FrostBound Player ID, read-only, with a copy button.
 * It is the id other players already see (leaderboards, cottage visits), never
 * the sign-in account id.
 */
export function PlayerIdRow({ playerId }: { playerId: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    setState((await copyText(playerId)) ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 1800);
  };

  return (
    <div className="fb-3d-playerid" role="group" aria-label="Player ID">
      <span className="fb-3d-playerid__label">Player ID</span>
      <div className="fb-3d-playerid__row">
        <code className="fb-3d-playerid__value" title={playerId}>
          {playerId}
        </code>
        <button
          type="button"
          className="fb-3d-playerid__copy"
          aria-label="Copy Player ID"
          data-keep-open
          onClick={() => void copy()}
        >
          <span aria-hidden="true">{state === "copied" ? "✓" : "⧉"}</span>
        </button>
      </div>
      <span className="fb-3d-playerid__note" role="status" aria-live="polite">
        {state === "copied"
          ? "Copied!"
          : state === "failed"
            ? "Press and hold the ID to copy it"
            : ""}
      </span>
    </div>
  );
}
