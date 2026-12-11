import { Box3, Vector3 } from "three";

export interface MovementInput {
  forward: number;
  strafe: number;
}

export function movementDirection(
  cameraDirection: Vector3,
  input: MovementInput,
): Vector3 {
  const forward = new Vector3(cameraDirection.x, 0, cameraDirection.z);
  if (forward.lengthSq() === 0 || (input.forward === 0 && input.strafe === 0)) {
    return new Vector3();
  }
  forward.normalize();
  const right = new Vector3(-forward.z, 0, forward.x);
  return forward
    .multiplyScalar(input.forward)
    .addScaledVector(right, input.strafe)
    .normalize();
}

export function canOccupy(
  position: Vector3,
  walkBounds: Box3,
  obstacles: readonly Box3[],
  radius = 0.38,
  height = 1.65,
): boolean {
  if (
    position.x - radius < walkBounds.min.x ||
    position.x + radius > walkBounds.max.x ||
    position.z - radius < walkBounds.min.z ||
    position.z + radius > walkBounds.max.z
  ) {
    return false;
  }

  const feet = position.y + 0.12;
  const head = position.y + height;
  return !obstacles.some(
    (box) =>
      box.max.y > feet &&
      box.min.y < head &&
      box.max.x > position.x - radius &&
      box.min.x < position.x + radius &&
      box.max.z > position.z - radius &&
      box.min.z < position.z + radius,
  );
}
