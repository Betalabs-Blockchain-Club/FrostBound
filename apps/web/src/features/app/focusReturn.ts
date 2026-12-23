/**
 * Moving to another route puts focus on <main>. A panel that opens as part of
 * that move would then record <main> as the thing to give focus back to, so
 * closing it left keyboard users at the top of the page. The route change
 * remembers the real opener first; the panel picks it up when it mounts.
 */
let opener: HTMLElement | null = null;

export function rememberOpener(): void {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active !== document.body &&
    active.id !== "fb-main"
  )
    opener = active;
}

export function takeOpener(): HTMLElement | null {
  const found = opener?.isConnected ? opener : null;
  opener = null;
  return found;
}
