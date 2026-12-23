import { useEffect, useState } from "react";
import "./loading.css";

export const LOADING_IMAGE = `${import.meta.env.BASE_URL}assets/loading/Frostbound%20Winter%20Village%20Festival.webp`;

const MESSAGES = [
  "Preparing your winter village...",
  "Lighting up the Christmas lights...",
  "Gathering the villagers...",
  "Preparing your decorations...",
] as const;
const SIGN_OUT_MESSAGES = [
  "Putting the village to sleep...",
  "See you next time!",
] as const;
const ALMOST = "Almost ready...";

/** Signing in waits for the village; signing out says goodbye. */
export type TransitionMode = "signIn" | "signOut";
export const MESSAGE_INTERVAL_MS = 2400;
/** After this long without finishing, say so rather than look frozen. */
export const SLOW_AFTER_MS = 12_000;

export function loadingMessage(
  index: number,
  progress: number | null,
  mode: TransitionMode = "signIn",
) {
  if (mode === "signOut")
    return SIGN_OUT_MESSAGES[index % SIGN_OUT_MESSAGES.length]!;
  if (progress !== null && progress >= 0.85) return ALMOST;
  return MESSAGES[index % MESSAGES.length]!;
}

/**
 * The picture shown from sign-in until the village is ready. `progress` is 0..1
 * from the readiness coordinator, or `null` while that is not running yet.
 */
export function WinterVillageLoading(props: {
  progress: number | null;
  failed?: readonly string[];
  /** Fading away because the village is ready. */
  leaving?: boolean;
  mode?: TransitionMode;
  onRetry?: () => void;
  /** Sign-in failure: a way out. Sign-out failure: a way back. */
  onSignOut?: () => void;
  onCancel?: () => void;
}) {
  const { progress, failed = [], leaving = false } = props;
  const mode = props.mode ?? "signIn";
  const [index, setIndex] = useState(0);
  const [slow, setSlow] = useState(false);
  const hasFailed = failed.length > 0;

  useEffect(() => {
    if (hasFailed || leaving) return;
    const rotate = setInterval(
      () => setIndex((i) => i + 1),
      MESSAGE_INTERVAL_MS,
    );
    const late = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => {
      clearInterval(rotate);
      clearTimeout(late);
    };
  }, [hasFailed, leaving]);

  const shown = progress === null ? null : Math.round(progress * 100);
  return (
    <div
      className={`fb-loading${leaving ? " fb-loading--leaving" : ""}`}
      data-testid="winter-loading"
      data-mode={mode}
      aria-busy={!leaving && !hasFailed}
    >
      <img
        className="fb-loading__art"
        src={LOADING_IMAGE}
        alt=""
        decoding="async"
        // @ts-expect-error `fetchpriority` is valid HTML; React 19 types lag.
        fetchpriority="high"
        draggable={false}
      />
      <div className="fb-loading__veil" aria-hidden="true" />
      <div className="fb-loading__panel">
        {hasFailed && mode === "signOut" ? (
          <div role="alert" className="fb-loading__failure">
            <p className="fb-loading__headline">
              We couldn&apos;t sign you out.
            </p>
            <p className="fb-loading__detail">
              You are still signed in. Check your connection and try again.
            </p>
            <div className="fb-loading__actions">
              <button type="button" onClick={props.onRetry}>
                Try again
              </button>
              <button
                type="button"
                className="fb-loading__quiet"
                onClick={props.onCancel}
              >
                Back to the village
              </button>
            </div>
          </div>
        ) : hasFailed ? (
          <div role="alert" className="fb-loading__failure">
            <p className="fb-loading__headline">
              The village could not finish loading.
            </p>
            <p className="fb-loading__detail">
              Still missing: {failed.join(", ")}. Check your connection and try
              again.
            </p>
            <div className="fb-loading__actions">
              <button type="button" onClick={props.onRetry}>
                Try again
              </button>
              {props.onSignOut && (
                <button
                  type="button"
                  className="fb-loading__quiet"
                  onClick={props.onSignOut}
                >
                  Sign out
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <p className="fb-loading__headline" role="status">
              {loadingMessage(index, progress, mode)}
            </p>
            <div
              className={`fb-loading__bar${shown === null ? " is-waiting" : ""}`}
              role="progressbar"
              aria-label="Loading the village"
              aria-valuemin={0}
              aria-valuemax={100}
              {...(shown === null ? {} : { "aria-valuenow": shown })}
            >
              <span
                className="fb-loading__fill"
                style={{ width: `${Math.max(shown ?? 0, 6)}%` }}
              />
            </div>
            {slow && (
              <p className="fb-loading__detail">
                This is taking longer than usual. Still working on it...
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
