import { useEffect, useState, type ReactNode } from "react";
import type { FrostyMood } from "./FrostyArt.js";
import { DialogueButton, FrostyDialogue } from "./FrostyDialogue.js";

const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Reveals a line letter by letter; `finish` shows the rest at once. */
function useTypewriter(text: string) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (reducedMotion()) {
      setShown(text.length);
      return;
    }
    setShown(0);
    const timer = window.setInterval(
      () => setShown((count) => Math.min(text.length, count + 1)),
      18,
    );
    return () => window.clearInterval(timer);
  }, [text]);
  return {
    typed: text.slice(0, shown),
    done: shown >= text.length,
    finish: () => setShown(text.length),
  };
}

/**
 * The story dialogue: a dimmed village, a large Frosty and his words. Used by
 * both the onboarding tour and later conversations.
 */
export function FrostyStage({
  label,
  mood,
  title,
  text,
  eyebrow,
  you,
  progress,
  corner,
  children,
  step,
  onBackdrop,
}: {
  label: string;
  mood: FrostyMood;
  title: string;
  text: string;
  eyebrow?: string;
  /** What the player just chose, echoed above the reply. */
  you?: string | undefined;
  progress?: { current: number; total: number };
  /** Skip or close control. */
  corner: ReactNode;
  /** Conversation choices. */
  children: ReactNode;
  step?: string;
  onBackdrop?: () => void;
}) {
  const { typed, done, finish } = useTypewriter(text);

  return (
    <div className="fb-frosty-stage">
      <div
        className="fb-frosty-stage__backdrop"
        aria-hidden="true"
        onPointerDown={onBackdrop}
      />
      <FrostyDialogue
        label={label}
        mood={mood}
        variant="illustrated"
        modal
        step={step}
        eyebrow={eyebrow}
        title={title}
        corner={corner}
        actions={children}
        footer={
          progress && (
            <ol className="fb-fd__progress" aria-hidden="true">
              {Array.from({ length: progress.total }, (_, i) => (
                <li
                  key={i}
                  data-state={
                    i < progress.current
                      ? "done"
                      : i === progress.current
                        ? "now"
                        : "next"
                  }
                />
              ))}
            </ol>
          )
        }
      >
        {you && <p className="fb-fd__you">“{you}”</p>}
        <p className="fb-fd__line" onClick={finish}>
          {/* The hidden full line reserves space, so nothing jumps. */}
          <span className="fb-fd__ghost" aria-hidden="true">
            {text}
          </span>
          <span aria-hidden="true">
            {typed}
            {!done && <i className="fb-fd__caret" />}
          </span>
          <span className="fb-frosty-sr" role="status">
            {text}
          </span>
        </p>
      </FrostyDialogue>
    </div>
  );
}

/** A conversation choice, as an antique manuscript control. */
export function Choice({
  children,
  onClick,
  primary = false,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <DialogueButton primary={primary} onClick={onClick}>
      <span aria-hidden="true">{primary ? "❅" : "❖"}</span> {children}
    </DialogueButton>
  );
}
