import { useEffect, useState } from "react";

/** A phone's shorter screen side is below this many CSS pixels; tablets are not. */
export const PHONE_SHORT_SIDE = 600;

export interface MobileLayout {
  /** A coarse-pointer, no-hover device with a short side under 600 CSS px. */
  phone: boolean;
  /** The viewport is taller than it is wide. */
  portrait: boolean;
}

export interface LayoutSignals {
  coarsePointer: boolean;
  noHover: boolean;
  /** The shorter side of the screen, in CSS pixels. */
  shortSide: number;
  viewportWidth: number;
  viewportHeight: number;
}

/** Pure decision: phones only, and "portrait" from the viewport itself. */
export function layoutFromSignals(signals: LayoutSignals): MobileLayout {
  return {
    phone:
      signals.coarsePointer &&
      signals.noHover &&
      signals.shortSide > 0 &&
      signals.shortSide < PHONE_SHORT_SIDE,
    portrait: signals.viewportHeight > signals.viewportWidth,
  };
}

type LayoutWindow = Pick<
  Window,
  "matchMedia" | "innerWidth" | "innerHeight" | "screen"
>;

export function readMobileLayout(win: LayoutWindow): MobileLayout {
  const matches = (query: string) => win.matchMedia?.(query).matches ?? false;
  const { width, height } = win.screen ?? { width: 0, height: 0 };
  return layoutFromSignals({
    coarsePointer: matches("(pointer: coarse)"),
    noHover: matches("(hover: none)"),
    // iOS reports the portrait screen size even when rotated; the minimum is
    // the short side either way.
    shortSide: Math.min(width || Infinity, height || Infinity),
    viewportWidth: win.innerWidth,
    viewportHeight: win.innerHeight,
  });
}

/** True on a phone, in either orientation (a one-off read, not live). */
export const isPhoneNow = (): boolean =>
  typeof window !== "undefined" && readMobileLayout(window).phone;

const SERVER_LAYOUT: MobileLayout = { phone: false, portrait: false };

const sameLayout = (a: MobileLayout, b: MobileLayout) =>
  a.phone === b.phone && a.portrait === b.portrait;

/** Live phone and orientation state; changes on rotate and on resize. */
export function useMobileLayout(): MobileLayout {
  const [layout, setLayout] = useState<MobileLayout>(() =>
    typeof window === "undefined" ? SERVER_LAYOUT : readMobileLayout(window),
  );
  useEffect(() => {
    const update = () =>
      setLayout((current) => {
        const next = readMobileLayout(window);
        return sameLayout(current, next) ? current : next;
      });
    update();
    const media = [
      window.matchMedia?.("(orientation: portrait)"),
      window.matchMedia?.("(pointer: coarse)"),
    ];
    for (const query of media) query?.addEventListener("change", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      for (const query of media) query?.removeEventListener("change", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return layout;
}

interface OrientationLock {
  lock?: (orientation: "landscape") => Promise<void>;
  unlock?: () => void;
}

/**
 * Asks the browser to hold landscape. It only works after a user gesture and,
 * on some browsers, only in fullscreen, so a refusal is expected and ignored:
 * the rotate overlay is the fallback. Fullscreen is never requested.
 */
export async function requestLandscapeLock(
  orientation: OrientationLock | undefined = typeof screen === "undefined"
    ? undefined
    : (screen.orientation as unknown as OrientationLock | undefined),
): Promise<boolean> {
  if (!orientation?.lock) return false;
  try {
    await orientation.lock("landscape");
    return true;
  } catch {
    return false;
  }
}

export function releaseLandscapeLock(
  orientation: OrientationLock | undefined = typeof screen === "undefined"
    ? undefined
    : (screen.orientation as unknown as OrientationLock | undefined),
): void {
  try {
    orientation?.unlock?.();
  } catch {
    // Nothing was locked.
  }
}
