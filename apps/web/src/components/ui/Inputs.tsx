import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "./cx.js";

export interface TextFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "id"
> {
  label: string;
  hint?: ReactNode;
  /** When set, marks the input invalid and announces the message. */
  error?: ReactNode;
}

/** Labelled input with hint and error text wired up for screen readers. */
export function TextField({
  label,
  hint,
  error,
  className,
  ...rest
}: TextFieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div className={cx("fb-field", className)}>
      <label htmlFor={id} className="fb-field__label">
        {label}
      </label>
      <input
        {...rest}
        id={id}
        className="fb-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? messageId : undefined}
      />
      {message && (
        <p
          id={messageId}
          className={error ? "fb-field__error" : "fb-field__hint"}
          role={error ? "alert" : undefined}
        >
          {message}
        </p>
      )}
    </div>
  );
}

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger";

export function Badge(props: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "fb-badge",
        `fb-badge--${props.tone ?? "neutral"}`,
        props.className,
      )}
    >
      {props.children}
    </span>
  );
}

/** Compact resource counter for the HUD, e.g. "❄️ Snowflakes 12". */
export function ResourcePill(props: {
  icon: ReactNode;
  label: string;
  value: number;
}) {
  return (
    <span className="fb-resource-pill">
      <span aria-hidden="true">{props.icon}</span>
      <span className="fb-visually-hidden">{props.label}</span>
      <span className="fb-resource-pill__value">
        {props.value.toLocaleString()}
      </span>
    </span>
  );
}
