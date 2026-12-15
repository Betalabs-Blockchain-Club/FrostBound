import { useState } from "react";
import type {
  ActionResult,
  SignedOutNotice,
} from "../../session/sessionController.js";
import "./signIn.css";

const NOTICES: Record<SignedOutNotice, string> = {
  expired: "Your session expired. Sign in again to continue.",
  signedOut: "You've signed out. See you soon!",
};

export function SignInScreen(props: {
  notice?: SignedOutNotice | undefined;
  onGoogle: () => Promise<ActionResult>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setBusy(true);
    setError(null);
    const result = await props.onGoogle();
    setBusy(false);
    if (!result.ok && result.message) setError(result.message);
  }

  return (
    <>
      <h2>Sign in</h2>
      {props.notice && (
        <p className="notice" role="status">
          {NOTICES[props.notice]}
        </p>
      )}
      <p>
        Use the Google account on the guest list to step into the winter
        village.
      </p>
      <button
        type="button"
        className="fb-google"
        disabled={busy}
        aria-busy={busy}
        onClick={() => void signIn()}
      >
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5Z"
          />
          <path
            fill="#4285F4"
            d="M47 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.9c-.6 3-2.3 5.5-4.800 7.200l7.700 6C44.300 38 47 31.800 47 24.500Z"
          />
          <path
            fill="#FBBC05"
            d="M10.500 28.600a14.500 14.500 0 0 1 0-9.200l-7.900-6.200a24 24 0 0 0 0 21.600Z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.500 0 11.900-2.100 15.800-5.800l-7.700-6c-2.200 1.500-5 2.300-8.100 2.300-6.300 0-11.600-4.200-13.500-9.900l-7.900 6.200C6.500 42.600 14.600 48 24 48Z"
          />
        </svg>
        {busy ? "Opening Google…" : "Continue with Google"}
      </button>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
