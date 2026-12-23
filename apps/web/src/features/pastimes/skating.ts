/* Skating on the close-up rink: plain numbers, no physics engine. */

/** Half the ice, matching the close-up's 4 by 3 tiles. */
export const RINK = { x: 7.6, z: 5.6 };
export const MAX_SPEED = 4.6;
export const SPIN_SECONDS = 0.9;

export interface Skater {
  x: number;
  z: number;
  /** Radians; 0 faces the camera (+z). */
  heading: number;
  speed: number;
  /** Seconds of spin left. */
  spin: number;
}

export interface SkateInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  brake: boolean;
}

export const NO_INPUT: SkateInput = {
  forward: false,
  back: false,
  left: false,
  right: false,
  brake: false,
};

export interface Point {
  x: number;
  z: number;
}

export type RouteId = "free" | "eight" | "slalom" | "gates";

export interface Route {
  id: RouteId;
  name: string;
  hint: string;
  /** Passed through in order. */
  checkpoints: Point[];
  /** Cones and gate posts to skate round. */
  obstacles: Point[];
}

const eight: Point[] = [
  [1.4, 1.5],
  [2.8, 2.4],
  [4.2, 0],
  [2.8, -2.4],
  [1.4, -1.5],
  [0, 0],
  [-1.4, 1.5],
  [-2.8, 2.4],
  [-4.2, 0],
  [-2.8, -2.4],
  [-1.4, -1.5],
  [0, 0],
].map(([x, z]) => ({ x: x!, z: z! }));

const gate = (x: number, z: number): Point[] => [
  { x, z: z - 0.9 },
  { x, z: z + 0.9 },
];

const COURSES: Route[] = [
  {
    id: "free",
    name: "Free skate",
    hint: "Glide wherever you like. Try a spin.",
    checkpoints: [],
    obstacles: [],
  },
  {
    id: "eight",
    name: "Figure eight",
    hint: "Follow the glowing markers round both loops.",
    checkpoints: eight,
    obstacles: [
      { x: 2.4, z: 0 },
      { x: -2.4, z: 0 },
    ],
  },
  {
    id: "slalom",
    name: "Cone slalom",
    hint: "Weave between the cones, one side and then the other.",
    checkpoints: [-4, -2, 0, 2, 4].map((x, i) => ({
      x,
      z: i % 2 ? -1.3 : 1.3,
    })),
    obstacles: [-4, -2, 0, 2, 4].map((x) => ({ x, z: 0 })),
  },
  {
    id: "gates",
    name: "Gate run",
    hint: "Skate through every gate, between the two posts.",
    checkpoints: [
      { x: 3, z: 1.8 },
      { x: 3, z: -1.8 },
      { x: -3, z: -1.8 },
      { x: -3, z: 1.8 },
    ],
    obstacles: [
      ...gate(3, 1.8),
      ...gate(3, -1.8),
      ...gate(-3, -1.8),
      ...gate(-3, 1.8),
    ],
  },
];

/** The courses, spread out to use the whole rink. */
const spread = ({ x, z }: Point): Point => ({ x: x * 1.35, z: z * 1.45 });
export const ROUTES: Route[] = COURSES.map((route) => ({
  ...route,
  checkpoints: route.checkpoints.map(spread),
  obstacles: route.obstacles.map(spread),
}));

export const startSkater = (): Skater => ({
  x: 0,
  z: 2.6,
  heading: Math.PI / 2,
  speed: 0,
  spin: 0,
});

const approach = (value: number, target: number, step: number) =>
  value < target
    ? Math.min(target, value + step)
    : Math.max(target, value - step);

export function stepSkater(
  skater: Skater,
  input: SkateInput,
  obstacles: readonly Point[],
  dt: number,
): Skater {
  let { x, z, heading, speed } = skater;
  const turn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  // Tighter turns when slow, wide arcs at speed.
  heading += turn * dt * (2.9 - Math.min(Math.abs(speed), MAX_SPEED) * 0.28);
  if (input.brake) speed = approach(speed, 0, 7 * dt);
  else if (input.forward) speed = approach(speed, MAX_SPEED, 3.2 * dt);
  else if (input.back) speed = approach(speed, -2, 2.6 * dt);
  // Otherwise glide: ice gives the speed up slowly.
  else speed = approach(speed, 0, 0.55 * dt);
  x += Math.sin(heading) * speed * dt;
  z += Math.cos(heading) * speed * dt;
  if (Math.abs(x) > RINK.x || Math.abs(z) > RINK.z) {
    x = Math.max(-RINK.x, Math.min(RINK.x, x));
    z = Math.max(-RINK.z, Math.min(RINK.z, z));
    speed *= Math.abs(speed) > 0.6 ? -0.3 : 0;
  }
  for (const obstacle of obstacles) {
    const away = Math.hypot(x - obstacle.x, z - obstacle.z);
    if (away >= 0.4 || away === 0) continue;
    x = obstacle.x + ((x - obstacle.x) / away) * 0.4;
    z = obstacle.z + ((z - obstacle.z) / away) * 0.4;
    speed *= 0.6;
  }
  return { x, z, heading, speed, spin: Math.max(0, skater.spin - dt) };
}

/** The next checkpoint to aim for, given where the skater now is. */
export function nextCheckpoint(
  route: Route,
  index: number,
  skater: Point,
): number {
  const target = route.checkpoints[index];
  return target && Math.hypot(skater.x - target.x, skater.z - target.z) < 0.8
    ? index + 1
    : index;
}
