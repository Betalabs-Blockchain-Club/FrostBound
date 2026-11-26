import { useEffect, useId, useRef, type ReactNode } from "react";
import { IconButton } from "./Button.js";
import { cx } from "./cx.js";

export function Card(props: {
  title?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  selected?: boolean;
  className?: string;
}) {
  const titleId = useId();
  return (
    <article
      className={cx(
        "fb-card",
        props.selected && "fb-card--selected",
        props.className,
      )}
      aria-labelledby={props.title ? titleId : undefined}
    >
      {props.title && (
        <h3 id={titleId} className="fb-card__title">
          {props.title}
        </h3>
      )}
      {props.children && <div className="fb-card__body">{props.children}</div>}
      {props.footer && <div className="fb-card__footer">{props.footer}</div>}
    </article>
  );
}

/**
 * Floating translucent panel, e.g. a village location panel. Renders as a
 * labelled region; pass `onClose` to show a close button.
 */
export function Panel(props: {
  title: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
  titleId?: string;
}) {
  const generatedId = useId();
  const titleId = props.titleId ?? generatedId;
  return (
    <section
      className={cx("fb-panel", props.className)}
      aria-labelledby={titleId}
    >
      <header className="fb-panel__header">
        <div>
          <h2 id={titleId} className="fb-panel__title">
            {props.title}
          </h2>
          {props.subtitle && (
            <p className="fb-panel__subtitle">{props.subtitle}</p>
          )}
        </div>
        {props.onClose && (
          <IconButton
            label={props.closeLabel ?? "Close"}
            icon="×"
            onClick={props.onClose}
          />
        )}
      </header>
      {props.children}
    </section>
  );
}

/**
 * Modal dialog built on the native <dialog> element, which provides focus
 * trapping, Escape to close, inert background and focus return for free.
 */
export function Dialog(props: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (props.open && !dialog.open) dialog.showModal();
    if (!props.open && dialog.open) dialog.close();
  }, [props.open]);

  return (
    <dialog
      ref={ref}
      className="fb-dialog"
      aria-labelledby={titleId}
      onClose={props.onClose}
      onCancel={(event) => {
        // Keep React state as the source of truth for open/closed.
        event.preventDefault();
        props.onClose();
      }}
      onClick={(event) => {
        // A click on the backdrop targets the <dialog> element itself.
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <Panel title={props.title} titleId={titleId} onClose={props.onClose}>
        {props.children}
        {props.actions && (
          <div className="fb-dialog__actions">{props.actions}</div>
        )}
      </Panel>
    </dialog>
  );
}
