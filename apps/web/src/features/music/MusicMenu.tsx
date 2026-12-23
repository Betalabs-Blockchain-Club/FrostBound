import { useSyncExternalStore } from "react";
import { music } from "./music.js";
import "./music.css";

/** The HUD's music switch and volume, with the credit the licence asks for. */
export function MusicMenu() {
  const { on, volume } = useSyncExternalStore(music.subscribe, music.snapshot);
  return (
    <details className="fb-music" data-menu>
      <summary aria-label={`Music ${on ? "on" : "off"}`}>
        <span aria-hidden="true">{on ? "🎵" : "🔇"}</span>
      </summary>
      <div className="fb-music__panel">
        <button
          type="button"
          aria-pressed={on}
          onClick={() => music.setOn(!on)}
        >
          Music: {on ? "on" : "off"}
        </button>
        <label>
          Volume
          <input
            type="range"
            min="0"
            max="100"
            value={Math.round(volume * 100)}
            onChange={(event) =>
              music.setVolume(Number(event.target.value) / 100)
            }
          />
        </label>
        <p>
          Music by{" "}
          <a href="https://incompetech.com" target="_blank" rel="noreferrer">
            Kevin MacLeod
          </a>
          ,{" "}
          <a
            href="https://creativecommons.org/licenses/by/4.0/"
            target="_blank"
            rel="noreferrer"
          >
            CC BY 4.0
          </a>
        </p>
      </div>
    </details>
  );
}
