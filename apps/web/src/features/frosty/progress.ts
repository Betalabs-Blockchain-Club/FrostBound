/** Onboarding state, remembered per player in this browser. */
export type OnboardingStatus = "completed" | "skipped";

export const onboardingKey = (playerId: string) =>
  `frostbound.frosty.v1.${playerId}`;

export function loadOnboarding(playerId: string): OnboardingStatus | null {
  try {
    const value = window.localStorage.getItem(onboardingKey(playerId));
    return value === "completed" || value === "skipped" ? value : null;
  } catch {
    return null;
  }
}

export function saveOnboarding(
  playerId: string,
  status: OnboardingStatus,
): void {
  try {
    window.localStorage.setItem(onboardingKey(playerId), status);
  } catch {
    // Storage blocked: the tour is simply offered again next visit.
  }
}
