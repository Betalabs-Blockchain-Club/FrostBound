/**
 * Module-level state that belongs to one signed-in player (a shared store, a
 * cache) registers a reset here. The session controller runs them all when a
 * session ends, so the next player on the same page never sees it.
 */
const resets = new Set<() => void>();

export function onSessionEnd(reset: () => void): void {
  resets.add(reset);
}

export function clearSessionData(): void {
  for (const reset of resets) {
    try {
      reset();
    } catch {
      // One failing reset must not stop the others.
    }
  }
}
