/*
 * Where the avatar can stand in the cottage, and a route between two points.
 * A small grid search, so furniture is walked around and the two rooms are only
 * joined through the doorway.
 */
export interface Area {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
export type Point = readonly [number, number];

export const LIVING: Area = { x0: -3.6, x1: 3.75, z0: -2.45, z1: 2.7 };
export const BEDROOM: Area = { x0: 4.25, x1: 10.6, z0: -2.45, z1: 2.7 };
export const DOORWAY: Area = { x0: 3.7, x1: 4.3, z0: 0.15, z1: 1.35 };

const STEP = 0.25;
const inside = (a: Area, x: number, z: number) =>
  x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1;

export function canStand(x: number, z: number, blocked: readonly Area[]) {
  if (![LIVING, BEDROOM, DOORWAY].some((room) => inside(room, x, z)))
    return false;
  return !blocked.some((area) => inside(area, x, z));
}

/** Points to walk through to get as close to `to` as the floor allows. */
export function route(
  from: Point,
  to: Point,
  blocked: readonly Area[],
): Point[] {
  const cell = (p: Point) =>
    [Math.round(p[0] / STEP), Math.round(p[1] / STEP)] as const;
  const [sx, sz] = cell(from);
  const distance = (x: number, z: number) =>
    Math.hypot(x * STEP - to[0], z * STEP - to[1]);
  const came = new Map<string, string | null>([[`${sx},${sz}`, null]]);
  const queue: [number, number][] = [[sx, sz]];
  let best = `${sx},${sz}`;
  let bestDistance = distance(sx, sz);
  for (let head = 0; head < queue.length && bestDistance > STEP * 0.8; head++) {
    const [x, z] = queue[head]!;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      const nx = x + dx;
      const nz = z + dz;
      const key = `${nx},${nz}`;
      // A diagonal may not cut a corner.
      if (
        came.has(key) ||
        !canStand(nx * STEP, nz * STEP, blocked) ||
        !canStand(nx * STEP, z * STEP, blocked) ||
        !canStand(x * STEP, nz * STEP, blocked)
      )
        continue;
      came.set(key, `${x},${z}`);
      queue.push([nx, nz]);
      if (distance(nx, nz) < bestDistance) {
        best = key;
        bestDistance = distance(nx, nz);
      }
    }
  }
  const path: Point[] = [];
  for (let at: string | null = best; at; at = came.get(at) ?? null) {
    const [x, z] = at.split(",").map(Number) as [number, number];
    path.unshift([x * STEP, z * STEP]);
  }
  return path.slice(1);
}
