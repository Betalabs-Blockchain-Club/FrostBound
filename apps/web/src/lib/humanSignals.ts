/**
 * What this browser tells the server about itself. Hard signals are things a
 * normal browser never has (a webdriver flag, a headless build, a test tool's
 * globals). Soft ones are about how the page is used: clicks that were never
 * preceded by any mouse movement, clicks that all land on the exact centre of
 * a button, or events a script made rather than a person. None of this proves
 * anything alone; the server counts it and pauses an account that keeps
 * showing it, and an administrator decides.
 */
const SOFT_MEMORY_MS = 10 * 60 * 1000;
const GLOBALS =
  /^(__playwright|__pw_|__nightmare|_phantom|callPhantom|__selenium|_selenium|domAutomation|__webdriver|\$?cdc_)/i;

let hard: string[] | null = null;
const soft = new Map<string, number>();
let watching = false;
let movesSinceClick = 0;
let stillClicks = 0;
let centredClicks = 0;

function mark(code: string) {
  soft.set(code, Date.now());
}

/** Fixed facts about the browser, worked out once. */
export function automationSignals(): string[] {
  if (hard) return hard;
  const found: string[] = [];
  if (typeof navigator === "undefined" || typeof window === "undefined")
    return (hard = found);
  if (navigator.webdriver === true) found.push("webdriver");
  if (/HeadlessChrome|PhantomJS/i.test(navigator.userAgent ?? ""))
    found.push("headless_ua");
  try {
    if (Object.getOwnPropertyNames(window).some((key) => GLOBALS.test(key)))
      found.push("automation_globals");
    else if (
      Object.getOwnPropertyNames(document).some((key) => GLOBALS.test(key))
    )
      found.push("automation_globals");
  } catch {
    // Not readable: nothing to report.
  }
  if (typeof screen !== "undefined" && screen.width === 0)
    found.push("zero_screen");
  return (hard = found);
}

/** Starts watching how the page is used. Safe to call more than once. */
export function startBehaviourWatch(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  window.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType === "mouse") movesSinceClick += 1;
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isTrusted) mark("untrusted_event");
      if (event.pointerType === "mouse") {
        stillClicks = movesSinceClick === 0 ? stillClicks + 1 : 0;
        if (stillClicks >= 3) mark("no_pointer_movement");
      }
      movesSinceClick = 0;
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted) mark("untrusted_event");
      // A keyboard "click" has no position; only real pointer clicks count.
      if (event.detail === 0) return;
      const button = (event.target as Element | null)?.closest?.("button");
      if (!button) return;
      const box = button.getBoundingClientRect();
      const off = Math.hypot(
        event.clientX - (box.left + box.width / 2),
        event.clientY - (box.top + box.height / 2),
      );
      centredClicks = off < 2 ? centredClicks + 1 : 0;
      if (centredClicks >= 4) mark("centered_clicks");
    },
    { capture: true, passive: true },
  );
}

export function currentSignals(): string[] {
  const cutoff = Date.now() - SOFT_MEMORY_MS;
  for (const [code, at] of soft) if (at < cutoff) soft.delete(code);
  return [...automationSignals(), ...soft.keys()];
}

/** The request header that carries them, or nothing when there are none. */
export function signalHeaders(): Record<string, string> {
  const signals = currentSignals();
  return signals.length ? { "x-play-signals": signals.join(",") } : {};
}

/** For tests. */
export function resetSignalsForTests(): void {
  hard = null;
  watching = false;
  soft.clear();
  movesSinceClick = 0;
  stillClicks = 0;
  centredClicks = 0;
}
