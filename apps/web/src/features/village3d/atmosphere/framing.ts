/** Camera distance that frames the player as in the reference screenshot. */
export const REFERENCE_DISTANCE = 6.2;

/**
 * How far back the village camera sits: one fixed distance (taken from the
 * reference view) at every stage, never adjusted for where the player is or
 * how they move, and the same on every screen so the player is the same size
 * on it. The player can still zoom and turn it by hand.
 */
export function villageFraming() {
  return {
    distance: REFERENCE_DISTANCE,
    /** Share of the viewport the lens is shifted up to show the horizon. */
    skyShift: 0.05,
  };
}

const PITCH = (27 * Math.PI) / 180;

/** Camera offset from the player for a given distance, looking diagonally. */
export function villageOffset(distance: number): [number, number, number] {
  const flat = (Math.cos(PITCH) * distance) / Math.SQRT2;
  return [flat, Math.sin(PITCH) * distance, flat];
}
