import type { ReactNode } from "react";
import { Button } from "./Button.js";
import { cx } from "./cx.js";

/** Decorative spinner; pair it with visible or screen-reader text. */
export function Spinner({ className }: { className?: string }) {
  return <span className={cx("fb-spinner", className)} aria-hidden="true" />;
}

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="fb-state fb-state--loading" role="status">
      <Spinner />
      <p className="fb-state__message">{label}</p>
    </div>
  );
}

export function EmptyState(props: {
  title: string;
  message?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="fb-state">
      {props.icon && (
        <span className="fb-state__icon" aria-hidden="true">
          {props.icon}
        </span>
      )}
      <h3 className="fb-state__title">{props.title}</h3>
      {props.message && <p className="fb-state__message">{props.message}</p>}
      {props.action}
    </div>
  );
}

export function ErrorState(props: {
  title?: string;
  message: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div className={cx("fb-state", "fb-state--error")} role="alert">
      <span className="fb-state__icon" aria-hidden="true">
        🥶
      </span>
      <h3 className="fb-state__title">
        {props.title ?? "Something went wrong"}
      </h3>
      <p className="fb-state__message">{props.message}</p>
      {props.onRetry && (
        <Button variant="secondary" onClick={props.onRetry}>
          {props.retryLabel ?? "Try again"}
        </Button>
      )}
    </div>
  );
}
