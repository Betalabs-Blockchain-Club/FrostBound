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

const CELL = 4;
/** Boxes wider than this many cells are checked every time instead. */
const MAX_CELLS = 64;

interface ObstacleIndex {
  count: number;
  cells: Map<number, Box3[]>;
  wide: Box3[];
}

// One index per obstacle list. The list only ever grows (push), so the length
// says whether the index is still current.
const indexes = new WeakMap<readonly Box3[], ObstacleIndex>();
const cellKey = (cx: number, cz: number) => cx * 65536 + cz;

function indexFor(obstacles: readonly Box3[]): ObstacleIndex {
  const known = indexes.get(obstacles);
  if (known && known.count === obstacles.length) return known;
  const cells = new Map<number, Box3[]>();
  const wide: Box3[] = [];
  for (const box of obstacles) {
    const x0 = Math.floor(box.min.x / CELL);
    const x1 = Math.floor(box.max.x / CELL);
    const z0 = Math.floor(box.min.z / CELL);
    const z1 = Math.floor(box.max.z / CELL);
    if (
      !Number.isFinite(x0 + x1 + z0 + z1) ||
      (x1 - x0 + 1) * (z1 - z0 + 1) > MAX_CELLS
    ) {
      wide.push(box);
      continue;
    }
    for (let cx = x0; cx <= x1; cx += 1)
      for (let cz = z0; cz <= z1; cz += 1) {
        const key = cellKey(cx, cz);
        const list = cells.get(key);
        if (list) list.push(box);
        else cells.set(key, [box]);
      }
  }
  const built = { count: obstacles.length, cells, wide };
  indexes.set(obstacles, built);
  return built;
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
  const hits = (box: Box3) =>
    box.max.y > feet &&
    box.min.y < head &&
    box.max.x > position.x - radius &&
    box.min.x < position.x + radius &&
    box.max.z > position.z - radius &&
    box.min.z < position.z + radius;

  const index = indexFor(obstacles);
  if (index.wide.some(hits)) return false;
  const x0 = Math.floor((position.x - radius) / CELL);
  const x1 = Math.floor((position.x + radius) / CELL);
  const z0 = Math.floor((position.z - radius) / CELL);
  const z1 = Math.floor((position.z + radius) / CELL);
  for (let cx = x0; cx <= x1; cx += 1)
    for (let cz = z0; cz <= z1; cz += 1) {
      const list = index.cells.get(cellKey(cx, cz));
      if (list?.some(hits)) return false;
    }
  return true;
}
