import type { Point } from "../townPlan.js";
import type { Pose, Prop } from "./activities.js";
import type { AgentState } from "./population.js";

/**
 * The eight figures the kit's scene already stands in the village: three
 * carolers by the tree and five children at the rink. They are not part of the
 * crowd (they never arrive or leave), but each has its own walk and its own
 * activity. No rendering here.
 */

export type CastModel = "caroler" | "kid";

export interface CastFigure {
  key: string;
  model: CastModel;
  /** The node's name in the kit scene, without the loader's suffix. */
  node: string;
  /** Where the town plan stands it. */
  home: Point;
}

export const CAST: readonly CastFigure[] = [
  { key: "tree-1", model: "caroler", node: "caroler", home: [1.4, 5] },
  { key: "tree-2", model: "caroler", node: "caroler", home: [2.5, 5.4] },
  { key: "tree-3", model: "caroler", node: "caroler", home: [3.6, 5] },
  // In this order they take up: skate, skate, watch, sit on the sled, chat.
  { key: "rink-1", model: "kid", node: "puffy-coat-kid", home: [-31.5, 32.6] },
  { key: "rink-2", model: "kid", node: "puffy-coat-kid", home: [-28.7, 33.3] },
  { key: "rink-3", model: "kid", node: "puffy-coat-kid", home: [-24, 31] },
  { key: "rink-4", model: "kid", node: "puffy-coat-kid", home: [-13.8, 32.6] },
  { key: "rink-5", model: "kid", node: "puffy-coat-kid", home: [-16.2, 31.3] },
];

export interface CastMember {
  id: number;
  key: string;
  model: CastModel;
  x: number;
  z: number;
  y: number;
  heading: number;
  speed: number;
  pace: number;
  moving: boolean;
  alpha: number;
  state: AgentState;
  pose: Pose;
  prop: Prop | null;
  /** What this one is doing, or walking to do. */
  task: string;
  path: Point[];
}

interface Act {
  pose: Pose;
  prop?: Prop;
  look: Point;
  state: AgentState;
}

/** One member's share of a scene: where to go, and what to do there. */
interface Part {
  task: string;
  to: Point;
  /** `t` seconds after getting there. */
  act: (t: number) => Act;
  /** Moves about while doing it, instead of standing at `to`. */
  glide?: (t: number) => Point;
}

interface Scene {
  seconds: number;
  parts: readonly Part[];
}

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const beat = (t: number, period: number, parts: number) =>
  Math.floor(((t % period) / period) * parts);

/* The tree. */

const TREE: Point = [0, 0];
const RING = 5;
const polar = (degrees: number, radius: number): Point => [
  Math.cos((degrees * Math.PI) / 180) * radius,
  Math.sin((degrees * Math.PI) / 180) * radius,
];
const bearing = ([x, z]: Point) => (Math.atan2(z, x) * 180) / Math.PI;

/** Round the ring, never through the tree; `turn` forces the long way. */
function aroundTree(from: Point, to: Point, turn?: number): Point[] {
  const start = bearing(from);
  const sweep = turn ?? ((bearing(to) - start + 540) % 360) - 180;
  const steps = Math.max(1, Math.ceil(Math.abs(sweep) / 20));
  return [
    ...Array.from({ length: steps + 1 }, (_, i) =>
      polar(start + (sweep * i) / steps, RING),
    ),
    to,
  ];
}

const swap = (cycle: number) =>
  [cycle % 3, (cycle + 1) % 3, (cycle + 2) % 3] as const;

const giveGifts = (cycle: number): Scene => {
  const [a, b, c] = swap(cycle);
  const spots = [polar(-8, 5), polar(12, 5), polar(34, 5.4)];
  const giver =
    (mine: number): Part["act"] =>
    (t) => {
      const turn = beat(t, 10, 2);
      const handing = t % 5 > 2.5;
      const holds = handing ? turn : 1 - turn;
      return {
        look: spots[1 - mine]!,
        state: "interacting",
        pose: handing && turn === mine ? "offer" : "talk",
        ...(holds === mine ? { prop: "gift" as const } : {}),
      };
    };
  const parts: Part[] = [];
  parts[a] = { task: "gift", to: spots[0]!, act: giver(0) };
  parts[b] = { task: "gift", to: spots[1]!, act: giver(1) };
  parts[c] = {
    task: "cheer-gifts",
    to: spots[2]!,
    act: (t) => ({
      look: polar(2, 5),
      state: "interacting",
      pose: beat(t, 6, 2) ? "clap" : "wave",
    }),
  };
  return { seconds: 14, parts };
};

const takePhoto = (cycle: number): Scene => {
  const [a, b, c] = swap(cycle);
  const camera = polar(48, 7);
  const pose =
    (offset: number): Part["act"] =>
    (t) => ({
      look: camera,
      state: "interacting",
      pose: beat(t + offset, 6, 3) === 2 ? "cheer" : "wave",
    });
  const parts: Part[] = [];
  parts[a] = {
    task: "pose",
    to: polar(38, 4.4),
    act: pose(0),
  };
  parts[b] = {
    task: "pose",
    to: polar(58, 4.4),
    act: pose(2),
  };
  parts[c] = {
    task: "photo",
    to: camera,
    act: () => ({
      look: polar(48, 4.4),
      state: "working",
      pose: "photo",
      prop: "camera",
    }),
  };
  return { seconds: 11, parts };
};

const decorate = (cycle: number): Scene => ({
  seconds: 14,
  parts: swap(cycle).map((slot, i) => ({
    task: "decorate",
    to: polar(-85 + slot * 28, 4.2),
    act: (t: number): Act => {
      const part = beat(t + i * 2, 8, 4);
      return part === 0
        ? { look: TREE, state: "working", pose: "bend", prop: "ornament" }
        : part < 3
          ? { look: TREE, state: "working", pose: "reach", prop: "ornament" }
          : { look: TREE, state: "interacting", pose: "cheer" };
    },
  })),
});

const chat = (cycle: number): Scene => ({
  seconds: 12,
  parts: swap(cycle).map((slot) => {
    const spots = [polar(72, 5), polar(88, 5), polar(80, 6.4)];
    return {
      task: "chat",
      to: spots[slot]!,
      act: (t: number): Act => ({
        look: polar(80, 5.5),
        state: "interacting",
        pose: t % 8 > 6 ? "laugh" : beat(t, 6, 3) === slot ? "talk" : "none",
      }),
    };
  }),
});

/** A lap of the tree between one thing and the next. */
const lap = (from: readonly Point[]): Scene => ({
  seconds: 0.5,
  parts: from.map((point) => ({
    task: "stroll",
    to: polar(bearing(point) + 180, RING),
    act: () => ({ look: TREE, state: "idle", pose: "none" }),
  })),
});

/* The rink. */

const RINK = { x0: -34, x1: -26, z0: 30.5, z1: 34.5 };
const onIce = ([x, z]: Point) =>
  x > RINK.x0 && x < RINK.x1 && z > RINK.z0 && z < RINK.z1;

/**
 * The kit's rink is boarded all the way round, with no gate: straight along the
 * north, curving at the two southern corners.
 */
const BOARDS: readonly Point[] = [
  [-34, 30.5],
  [-34, 32.5],
  [-32, 34.5],
  [-28, 34.5],
  [-26, 32.5],
  [-26, 30.5],
  [-34, 30.5],
];

export function boardsDistance(x: number, z: number): number {
  return Math.min(
    ...BOARDS.slice(1).map((b, i) => {
      const a = BOARDS[i]!;
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(
        0,
        Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)),
      );
      return distance([x, z], [a[0] + dx * t, a[1] + dz * t]);
    }),
  );
}

/** How high to lift whoever is crossing the boards, so that they climb over. */
export function overBoards(x: number, z: number): number {
  return 1.3 * Math.max(0, 1 - boardsDistance(x, z) / 0.7);
}

/** Where the children climb in and out. */
const GATE_IN: Point = [-30, 33.4];
const GATE_OUT: Point = [-30, 35.6];
/** A clear lane south of the rink, the fort and the sled. */
const LANE = 37.8;

/** Down to the lane, stepping round the snow fort first if behind it. */
const toLane = ([x, z]: Point): Point[] =>
  x > -20 && x < -14 && z < 33
    ? [
        [x, z],
        [-13, z],
        [-13, LANE],
      ]
    : [
        [x, z],
        [x, LANE],
      ];

function aroundRink(from: Point, to: Point): Point[] {
  const [a, b] = [onIce(from), onIce(to)];
  if (a && b) return [to];
  if (a) return [GATE_IN, GATE_OUT, ...aroundRink(GATE_OUT, to)];
  if (b) return [...aroundRink(from, GATE_OUT), GATE_IN, to];
  // Two places just outside the gate need no detour.
  const byGate = ([x, z]: Point) => z >= 35 && x >= RINK.x0 && x <= -25;
  if (byGate(from) && byGate(to)) return [to];
  return [...toLane(from), ...toLane(to).reverse()];
}

const SPEED_ON_ICE = 0.6;
const ice = (t: number): Point => {
  const angle = Math.PI / 2 + t * SPEED_ON_ICE;
  return [-30 + Math.cos(angle) * 2.8, 32.4 + Math.sin(angle) * 1.2];
};
const RINK_MIDDLE: Point = [-30, 32.6];
const SLED: Point = [-14.3, 35.8];
const BESIDE_SLED: Point = [-12.9, 35.8];
const WATCHING: Point = [-27.6, 36];

const RINK_PARTS: readonly Part[] = [
  ...[0, 1].map((): Part => ({
    task: "skate",
    to: ice(0),
    glide: ice,
    act: () => ({ look: RINK_MIDDLE, state: "interacting", pose: "skate" }),
  })),
  {
    task: "watch",
    to: WATCHING,
    act: (t) => ({
      look: RINK_MIDDLE,
      state: "resting",
      pose: (["cheer", "clap", "wave", "talk"] as const)[beat(t, 12, 4)]!,
    }),
  },
  {
    task: "sit",
    to: SLED,
    act: (t) => ({
      look: BESIDE_SLED,
      state: "resting",
      pose: beat(t, 10, 2) ? "sitEat" : "sit",
      ...(beat(t, 10, 2) ? { prop: "cookie" as const } : {}),
    }),
  },
  {
    task: "chat",
    to: BESIDE_SLED,
    act: (t) => ({
      look: SLED,
      state: "interacting",
      pose: t < 2.5 ? "wave" : t % 7 > 5 ? "laugh" : "talk",
    }),
  },
];

/** Everyone moves one part along, so each child takes every turn. */
const rinkScene = (turn: number): Scene => ({
  seconds: 15,
  parts: [0, 1, 2, 3, 4].map((i) => RINK_PARTS[(i + turn) % 5]!),
});

/**
 * A troupe plays scene after scene. Each member walks to its own place and
 * starts on arrival; the scene's clock starts when the last one gets there.
 */
function createTroupe(
  members: CastMember[],
  next: (index: number, members: CastMember[]) => Scene,
  route: (from: Point, to: Point, part: Part) => Point[],
) {
  let index = -1;
  let scene: Scene;
  let time = 0;
  const since = members.map(() => 0);

  const begin = () => {
    index += 1;
    scene = next(index, members);
    time = 0;
    members.forEach((member, i) => {
      const part = scene.parts[i]!;
      since[i] = 0;
      member.task = part.task;
      const here: Point = [member.x, member.z];
      // Already there, such as a skater who carries on skating.
      member.path =
        part.glide && onIce(here) ? [part.to] : route(here, part.to, part);
    });
  };

  const walk = (member: CastMember, dt: number) => {
    let left = member.speed * dt;
    while (left > 0 && member.path.length) {
      const [x, z] = member.path[0]!;
      const gap = distance([member.x, member.z], [x, z]);
      if (gap <= left) {
        [member.x, member.z] = [x, z];
        member.path.shift();
      } else {
        member.x += ((x - member.x) / gap) * left;
        member.z += ((z - member.z) / gap) * left;
        member.heading = Math.atan2(x - member.x, z - member.z);
      }
      left -= gap;
    }
  };

  return (dt: number) => {
    if (index < 0) begin();
    let arrived = true;
    members.forEach((member, i) => {
      const part = scene.parts[i]!;
      if (member.path.length) {
        walk(member, dt);
        member.moving = true;
        member.state = "walking";
        member.pose = "none";
        member.prop = null;
        member.y = 0;
        arrived = false;
        return;
      }
      since[i]! += dt;
      const t = since[i]!;
      const now = part.act(t);
      member.moving = false;
      member.state = now.state;
      member.pose = now.pose;
      member.prop = now.prop ?? null;
      member.y = onIce([member.x, member.z]) ? 0.06 : 0;
      let look = now.look;
      if (part.glide) {
        const [x, z] = part.glide(t);
        look = [x + (x - member.x) * 20, z + (z - member.z) * 20];
        member.heading = Math.atan2(look[0] - x, look[1] - z);
        [member.x, member.z] = [x, z];
      } else
        member.heading = Math.atan2(look[0] - member.x, look[1] - member.z);
    });
    if (!arrived) return;
    time += dt;
    if (time >= scene.seconds) begin();
  };
}

export function createCast() {
  const members: CastMember[] = CAST.map((figure, i) => ({
    // Negative, so that they never share an id with the crowd.
    id: -1 - i,
    key: figure.key,
    model: figure.model,
    x: figure.home[0],
    z: figure.home[1],
    y: 0,
    heading: figure.model === "caroler" ? Math.PI : 0,
    speed: (figure.model === "kid" ? 1.45 : 1.15) + (i % 3) * 0.1,
    pace: 1,
    moving: false,
    alpha: 1,
    state: "idle",
    pose: "none",
    prop: null,
    task: "",
    path: [],
  }));

  const tree = [giveGifts, takePhoto, decorate, chat];
  const troupes = [
    createTroupe(
      members.filter((m) => m.model === "caroler"),
      (index, troupe) =>
        index % 2
          ? lap(troupe.map((m) => [m.x, m.z]))
          : tree[(index / 2) % tree.length]!(Math.floor(index / 8)),
      (from, to, part) =>
        aroundTree(from, to, part.task === "stroll" ? 180 : undefined),
    ),
    createTroupe(
      members.filter((m) => m.model === "kid"),
      (index) => rinkScene(index),
      (from, to) => aroundRink(from, to),
    ),
  ];

  return {
    agents: members as readonly CastMember[],
    step: (dt: number) => troupes.forEach((troupe) => troupe(dt)),
  };
}
