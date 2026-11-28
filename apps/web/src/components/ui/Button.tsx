import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx.js";
import { Spinner } from "./States.js";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md";
  fullWidth?: boolean;
  /** Shows a spinner, sets aria-busy and blocks clicks while true. */
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  loading = false,
  icon,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        "fb-button",
        `fb-button--${variant}`,
        size === "sm" && "fb-button--sm",
        fullWidth && "fb-button--full",
        className,
      )}
    >
      {loading ? <Spinner /> : icon && <span aria-hidden="true">{icon}</span>}
      {children}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name; required because the button shows only an icon. */
  label: string;
  icon: ReactNode;
}

export function IconButton({
  label,
  icon,
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      title={label}
      className={cx("fb-icon-button", className)}
    >
      <span aria-hidden="true">{icon}</span>
    </button>
  );
}
