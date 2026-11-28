import { useId, useState, type FormEvent } from "react";
import type {
  ActionResult,
  SignedOutNotice,
} from "../../session/sessionController.js";

function EmailForm(props: {
  submitLabel: string;
  onSubmit: (email: string) => Promise<ActionResult>;
  initialError?: string | undefined;
}) {
  const inputId = useId();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(props.initialError ?? null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await props.onSubmit(email);
    setBusy(false);
    if (!result.ok) setError(result.message);
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <label htmlFor={inputId}>College email</label>
      <input
        id={inputId}
        type="email"
        inputMode="email"
        autoComplete="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? "Please wait…" : props.submitLabel}
      </button>
    </form>
  );
}

const NOTICES: Record<SignedOutNotice, string> = {
  expired: "Your session expired. Sign in again to continue.",
  signedOut: "You've signed out. See you soon!",
};

export function SignInScreen(props: {
  notice?: SignedOutNotice | undefined;
  onSendLink: (email: string) => Promise<ActionResult>;
}) {
  return (
    <>
      <h2>Sign in</h2>
      {props.notice && (
        <p className="notice" role="status">
          {NOTICES[props.notice]}
        </p>
      )}
      <p>
        Enter your college email and we'll send you a sign-in link. No password
        or wallet needed.
      </p>
      <EmailForm
        submitLabel="Email me a sign-in link"
        onSubmit={props.onSendLink}
      />
    </>
  );
}

export function LinkSentScreen(props: { email: string; onBack: () => void }) {
  return (
    <>
      <h2>Check your inbox</h2>
      <p role="status">
        We sent a sign-in link to <strong>{props.email}</strong>. Open it on
        this device to enter FROSTBOUND.
      </p>
      <button type="button" className="secondary" onClick={props.onBack}>
        Use a different email
      </button>
    </>
  );
}

export function ConfirmEmailScreen(props: {
  error?: string | undefined;
  onConfirm: (email: string) => Promise<ActionResult>;
}) {
  return (
    <>
      <h2>Confirm your email</h2>
      <p>
        For your security, enter the email address the sign-in link was sent to.
      </p>
      <EmailForm
        submitLabel="Continue"
        onSubmit={props.onConfirm}
        initialError={props.error}
      />
    </>
  );
}
