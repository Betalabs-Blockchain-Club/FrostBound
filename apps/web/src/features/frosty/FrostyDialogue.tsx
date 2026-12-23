/**
 * Every conversation with Frosty, in one look: a rolled scroll of aged
 * parchment with his painting on the page. Layouts differ, the identity does
 * not:
 *
 * - `compact`: a short line or notice.
 * - `standard`: an ordinary conversation.
 * - `illustrated`: Frosty large beside the message.
 * - `instructional`: longer explanations with a list and notes.
 */
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { portraitFor, type DialogueMood } from "./portraits.js";
import "./dialogue.css";

export type DialogueVariant =
  "compact" | "standard" | "illustrated" | "instructional";

export interface DialogueNote {
  label: string;
  text: ReactNode;
  /** A rubric mark: `rubric` (red) for a warning, `gilt` for a hint. */
  tone?: "gilt" | "rubric";
}

export function FrostyDialogue({
  label,
  mood = "explaining",
  variant = "standard",
  eyebrow,
  title,
  lead,
  children,
  items,
  notes,
  secondary,
  actions,
  corner,
  footer,
  modal = false,
  onEscape,
  className = "",
  step,
}: {
  /** The dialog's accessible name. */
  label: string;
  mood?: DialogueMood;
  variant?: DialogueVariant;
  eyebrow?: string | undefined;
  title?: string;
  /** The opening paragraph; it gets the illuminated initial. */
  lead?: ReactNode;
  children?: ReactNode;
  items?: readonly string[];
  notes?: readonly DialogueNote[];
  secondary?: ReactNode;
  /** The antique buttons (see `DialogueButton`). */
  actions?: ReactNode;
  /** A small control at the top corner, such as Skip or Close. */
  corner?: ReactNode;
  footer?: ReactNode;
  /** Keeps keyboard focus inside the dialogue. */
  modal?: boolean;
  /** Called on Escape. */
  onEscape?: () => void;
  className?: string;
  step?: string | undefined;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (modal) panel.current?.focus({ preventScroll: true });
  }, [modal]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && onEscape) {
      onEscape();
      return;
    }
    if (!modal || event.key !== "Tab") return;
    const controls = panel.current?.querySelectorAll<HTMLElement>("button");
    if (!controls?.length) return;
    const first = controls[0]!;
    const last = controls[controls.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <section
      ref={panel}
      className={`fb-fd fb-fd--${variant} ${className}`.trim()}
      role="dialog"
      aria-label={label}
      aria-modal={modal || undefined}
      tabIndex={modal ? -1 : undefined}
      data-tour-step={step}
      data-mood={mood}
      onKeyDown={onKeyDown}
    >
      <RoughEdge />
      <div className="fb-fd__sheet">
        <div className="fb-fd__paper" aria-hidden="true">
          <span className="fb-fd__curl" />
        </div>
        {variant !== "compact" &&
          ["tl", "tr", "bl"].map((corner) => (
            <Flourish key={corner} corner={corner} />
          ))}
        <div className="fb-fd__text">
          {corner && <div className="fb-fd__corner">{corner}</div>}
          <div className="fb-fd__head">
            <img
              className="fb-fd__portrait"
              src={portraitFor(mood)}
              alt=""
              loading="lazy"
              decoding="async"
            />
            <div className="fb-fd__heading">
              {eyebrow && <p className="fb-fd__eyebrow">❦ {eyebrow} ❦</p>}
              {title && <h3 className="fb-fd__title">{title}</h3>}
            </div>
          </div>
          {variant !== "compact" && (
            <p className="fb-fd__rule" aria-hidden="true">
              <span>✦</span>
            </p>
          )}
          <div className="fb-fd__body">
            {lead && <p className="fb-fd__lead">{lead}</p>}
            {children}
            {items && items.length > 0 && (
              <ul className="fb-fd__items">
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {notes?.map((note) => (
              <p
                key={note.label}
                className={`fb-fd__note fb-fd__note--${note.tone ?? "gilt"}`}
              >
                <strong>{note.label}</strong> {note.text}
              </p>
            ))}
            {secondary && <div className="fb-fd__secondary">{secondary}</div>}
          </div>
          {actions && <footer className="fb-fd__actions">{actions}</footer>}
          {footer}
        </div>
      </div>
    </section>
  );
}

/** An antique manuscript control; `seal` makes it a round wax seal. */
export function DialogueButton({
  children,
  onClick,
  primary = false,
  seal = false,
  autoFocus,
  label,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  seal?: boolean;
  autoFocus?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      className={`fb-fd__button${primary ? " is-primary" : ""}${
        seal ? " is-seal" : ""
      }`}
      onClick={onClick}
      autoFocus={autoFocus}
      aria-label={label}
    >
      {children}
    </button>
  );
}

/** Roughens the parchment's edges so no side is a straight line. */
function RoughEdge() {
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
      style={{ position: "absolute" }}
    >
      <filter id="fb-fd-rough" x="-4%" y="-4%" width="108%" height="108%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.028 0.04"
          numOctaves="3"
          seed="7"
          result="noise"
        />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="16" />
      </filter>
    </svg>
  );
}

/** A gilt corner flourish; the corners are this one, mirrored. */
function Flourish({ corner }: { corner: string }) {
  return (
    <svg
      className={`fb-fd__flourish fb-fd__flourish--${corner}`}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M4 60V10C4 6 6 4 10 4h50M12 60V16c0-2 2-4 4-4h44"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M16 48c0-10 8-16 18-16-6 2-8 6-6 10s8 4 10 0c0 8-8 12-14 10-4-1-8-2-8-4zM20 20c6 0 10 4 10 8-4-2-8-2-10 0z"
        fill="currentColor"
      />
      <circle cx="10" cy="10" r="3.2" fill="currentColor" />
    </svg>
  );
}
