/** Inside this share of the radius the stick reads as centred. */
export const JOYSTICK_DEAD_ZONE = 0.08;

export interface JoystickReading {
  /** Strafe, -1 (left) to 1 (right). */
  x: number;
  /** Screen vertical, -1 (up/forward) to 1 (down/back). */
  y: number;
  /** Where to draw the thumb, as a share of the radius (length at most 1). */
  thumbX: number;
  thumbY: number;
}

const CENTRED: JoystickReading = { x: 0, y: 0, thumbX: 0, thumbY: 0 };

/**
 * Turns a finger offset from the stick's centre into a movement vector.
 * The offset is clamped to a circle, so a diagonal never exceeds the length of
 * a straight push; the dead zone is removed and the rest rescaled so movement
 * starts smoothly from zero at its edge.
 */
export function readJoystick(
  dx: number,
  dy: number,
  radius: number,
  deadZone: number = JOYSTICK_DEAD_ZONE,
): JoystickReading {
  if (!(radius > 0) || !Number.isFinite(dx) || !Number.isFinite(dy))
    return CENTRED;
  const length = Math.hypot(dx, dy);
  if (length === 0) return CENTRED;
  const share = Math.min(1, length / radius);
  const unitX = dx / length;
  const unitY = dy / length;
  const thumbX = unitX * share;
  const thumbY = unitY * share;
  if (share <= deadZone) return { x: 0, y: 0, thumbX, thumbY };
  const strength = (share - deadZone) / (1 - deadZone);
  return { x: unitX * strength, y: unitY * strength, thumbX, thumbY };
}
