/**
 * The walking input reaches the 3D scene through four data attributes on its
 * canvas (the joystick and the keys write them; the scene reads them every
 * frame). The scene's contents mount when its models have loaded, which can be
 * after a finger is already on the joystick or a key is already down, so the
 * starting values may only fill in what is missing. Overwriting them with "0"
 * wiped that live input and stopped the player mid-walk.
 */
export function ensureMoveInputs(input: DOMStringMap): void {
  input.moveForward ??= "0";
  input.moveBackward ??= "0";
  input.moveLeft ??= "0";
  input.moveRight ??= "0";
}
