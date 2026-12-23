import { takeOpener } from "../app/focusReturn.js";
import { Suspense, useEffect, useId, useRef, type ReactNode } from "react";
import type { SurfaceTheme } from "./environments.js";
import "../fantasy/fantasy.css";

/**
 * A themed, diegetic surface (diary pages, notice board, ledger…) that opens
 * inside the 3D viewport and hosts an existing feature screen.
 */
export function FeatureSurface({
  title,
  theme,
  onClose,
  children,
}: {
  title: string;
  theme: SurfaceTheme;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const surface = useRef<HTMLElement>(null);

  // Read through a ref so the effect below runs once per opening. Listing
  // onClose as a dependency re-ran it on every parent render, which pulled
  // focus out of the panel and back again.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previous =
      takeOpener() ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    const previousLabel = previous?.getAttribute("aria-label") ?? null;
    surface.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // Give focus back to whatever opened the panel. The village HUD can
      // re-create that button while the panel is open, so look it up by its
      // label when the original element has gone.
      const target = previous?.isConnected
        ? previous
        : previousLabel
          ? Array.from(
              document.querySelectorAll<HTMLElement>("[aria-label]"),
            ).find((el) => el.getAttribute("aria-label") === previousLabel)
          : null;
      target?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <section
      ref={surface}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      tabIndex={-1}
      className={`fb-surface fb-surface--${theme}`}
      data-surface-theme={theme}
    >
      <header className="fb-surface__header">
        <h2 id={titleId} className="fb-surface__title">
          {title}
        </h2>
        <button
          type="button"
          className="fb-surface__close"
          aria-label={`Close ${title}`}
          onClick={onClose}
        >
          ✕
        </button>
      </header>
      <div
        className="fb-surface__body"
        // Keyboard users must be able to scroll a long panel, and a scroll
        // area with nothing focusable inside is otherwise unreachable.
        tabIndex={0}
        role="region"
        aria-label="Panel content"
      >
        <Suspense fallback={<p role="status">Opening…</p>}>{children}</Suspense>
      </div>
    </section>
  );
}
