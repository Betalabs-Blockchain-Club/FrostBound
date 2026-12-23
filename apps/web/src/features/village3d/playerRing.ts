/** Pure rules for the golden ring under the player's feet. */

/** Brightness while walking and at rest (0 to 1). */
export const RING_MOVING = 1;
export const RING_STILL = 0.38;

/** Moves `current` toward `target`, the same way at any frame rate. */
export function easeToward(
  current: number,
  target: number,
  rate: number,
  seconds: number,
): number {
  return target + (current - target) * Math.exp(-rate * Math.max(0, seconds));
}

/**
 * The ring's next brightness. It brightens quickly when the player starts to
 * walk and fades slowly once they stop, so it never flickers on a short pause.
 */
export function nextRingLevel(
  level: number,
  moving: boolean,
  seconds: number,
): number {
  return moving
    ? easeToward(level, RING_MOVING, 9, seconds)
    : easeToward(level, RING_STILL, 2.2, seconds);
}

/** Whether the player moved on the ground this frame. */
export function isWalking(
  dx: number,
  dz: number,
  seconds: number,
  minSpeed = 0.15,
): boolean {
  if (seconds <= 0) return false;
  return Math.hypot(dx, dz) / seconds > minSpeed;
}

/**
 * The ground's upward direction from its height one step along x and along z.
 * Heights that jump (an edge, a missing sample) are ignored, so the ring stays
 * flat there instead of standing on end.
 */
export function groundNormal(
  here: number,
  alongX: number,
  alongZ: number,
  step: number,
  maxRise = 1,
): [number, number, number] {
  const rise = (height: number) =>
    Number.isFinite(height) && Math.abs(height - here) <= maxRise
      ? (height - here) / step
      : 0;
  const nx = -rise(alongX);
  const nz = -rise(alongZ);
  const length = Math.hypot(nx, 1, nz);
  return [nx / length, 1 / length, nz / length];
}
