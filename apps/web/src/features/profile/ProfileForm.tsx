import { useId, useState, type FormEvent } from "react";
import {
  DISPLAY_NAME_MAX_LENGTH,
  validateDisplayName,
  type AvatarId,
} from "@frostbound/contracts";
import type { ActionResult } from "../../session/sessionController.js";
import { AVATAR_OPTIONS } from "./avatars.js";

/** Display name + avatar picker, shared by onboarding and profile editing. */
export function ProfileForm(props: {
  initialName: string;
  initialAvatar: AvatarId;
  submitLabel: string;
  onSubmit: (displayName: string, avatarId: AvatarId) => Promise<ActionResult>;
  onCancel?: () => void;
  /** Controlled avatar, e.g. when a look is picked in the 3D profile room. */
  avatar?: AvatarId;
  onAvatarChange?: (avatarId: AvatarId) => void;
}) {
  const nameId = useId();
  const hintId = useId();
  const [name, setName] = useState(props.initialName);
  const [ownAvatar, setOwnAvatar] = useState<AvatarId>(props.initialAvatar);
  const avatar = props.avatar ?? ownAvatar;
  const setAvatar = (next: AvatarId) => {
    setOwnAvatar(next);
    props.onAvatarChange?.(next);
  };
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const check = validateDisplayName(name);
  const nameError = touched && !check.ok ? check.message : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (!check.ok) return;
    setBusy(true);
    setServerError(null);
    const result = await props.onSubmit(name, avatar);
    setBusy(false);
    if (!result.ok) setServerError(result.message);
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <label htmlFor={nameId}>Display name</label>
      <input
        id={nameId}
        value={name}
        maxLength={DISPLAY_NAME_MAX_LENGTH + 5}
        autoComplete="nickname"
        aria-invalid={nameError ? true : undefined}
        aria-describedby={hintId}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => setTouched(true)}
      />
      <p id={hintId} className={nameError ? "field-error" : "hint"}>
        {nameError ??
          "Shown to other players. 3–20 letters, numbers or spaces."}
      </p>

      <fieldset className="avatar-picker">
        <legend>Profile picture</legend>
        {AVATAR_OPTIONS.map((option) => (
          <label key={option.id} className="avatar-option">
            <input
              type="radio"
              name="avatar"
              value={option.id}
              checked={avatar === option.id}
              onChange={() => setAvatar(option.id)}
            />
            <span aria-hidden="true">{option.symbol}</span>
            <span className="visually-hidden">{option.label}</span>
          </label>
        ))}
      </fieldset>

      {serverError && (
        <p className="field-error" role="alert">
          {serverError}
        </p>
      )}
      <div className="actions">
        <button type="submit" disabled={busy}>
          {busy ? "Saving…" : props.submitLabel}
        </button>
        {props.onCancel && (
          <button type="button" className="secondary" onClick={props.onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
