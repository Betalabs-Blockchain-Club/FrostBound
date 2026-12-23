import { ROADS, type Point } from "../townPlan.js";
import { createNetwork, project, type Anchor } from "./routes.js";
import {
  VENUES,
  type Moment,
  type Pose,
  type Prop,
  type Venue,
} from "./activities.js";

/**
 * The villagers who come and go: a small seeded simulation with no rendering.
 * Santa, Frosty and the other authored characters are not part of it, so they
 * are always where the player expects them.
 */

export type CrowdLevel = "quiet" | "normal" | "festive";
export type Role = "resident" | "child" | "caroler" | "elf";
export type GroupKind = "single" | "pair" | "family" | "children" | "choir";
export type ZoneId =
  | "square"
  | "choir"
  | "market"
  | "rink"
  | "cottages"
  | "stable"
  | "lot"
  | "cocoa"
  | "snow"
  | "junction"
  | "plaza"
  | "avenue"
  | "ring"
  | "bridge"
  | "north";

/** What a villager is doing right now. */
export type AgentState =
  "idle" | "walking" | "working" | "interacting" | "resting";

export const POPULATION_CONFIG = {
  /** Most villagers alive at once. */
  maximum: { desktop: 18, mobile: 8 },
  /** Share of the maximum each crowd level aims for. */
  share: { quiet: 0.12, normal: 0.45, festive: 1 },
  /** Seconds a crowd level lasts. */
  phase: [45, 110],
  /** Seconds between arrivals. */
  arrivalGap: 2.5,
  fadeSeconds: 1.2,
  /** Nobody appears this close to the player. */
  privacy: 12,
  /** Share of villagers who are always on their way somewhere. */
  strollers: 0.45,
  /** Closest two standing villagers may be. */
  spacing: 1.2,
} as const;

/** Standing places strung along a path, each side of it. */
interface Line {
  from: Point;
  to: Point;
  /** Distances to either side of the path, in metres; negative is the left. */
  sides: readonly number[];
}

interface Zone {
  id: ZoneId;
  areas: readonly (readonly [number, number, number, number])[];
  lines?: readonly Line[];
  /** People may stand on the paving here, as on a bridge. */
  pavement?: boolean;
  within?: (x: number, z: number) => boolean;
  /** What a lone villager looks at. */
  focus: Point;
  cap: number;
  weight: (hour: number) => number;
  groups: Partial<Record<GroupKind, number>>;
}

const between = (hour: number, from: number, to: number) =>
  hour >= from && hour < to;

export const ZONES: readonly Zone[] = [
  {
    id: "square",
    areas: [[-9, 9, -9, 9]],
    within: (x, z) => between(Math.hypot(x, z), 4.5, 8.4),
    focus: [0, 0],
    cap: 22,
    weight: (h) => (between(h, 10, 22) ? 3 : 1),
    groups: { single: 2, pair: 2, family: 2, children: 1 },
  },
  {
    id: "choir",
    areas: [[-9, -4, -8, -3]],
    within: (x, z) => between(Math.hypot(x, z), 6, 9.5),
    focus: [-11, -10],
    cap: 6,
    weight: (h) => (between(h, 16, 22) ? 2 : 0),
    groups: { choir: 1 },
  },
  {
    id: "market",
    areas: [
      [-46, -26, -9.5, -2],
      [-46, -30, -16, -14.5],
    ],
    lines: [
      { from: [-28, -12], to: [-46, -12], sides: [-3.1, -4.1, 3.1, 4.1] },
    ],
    focus: [-36, -5.5],
    cap: 12,
    weight: (h) => (between(h, 9, 19) ? 3 : 0.5),
    groups: { single: 3, pair: 2, family: 1 },
  },
  {
    id: "rink",
    areas: [
      [-25, -21, 30, 36],
      [-34, -26, 35.5, 37.5],
    ],
    focus: [-30, 32.5],
    cap: 10,
    weight: (h) => (between(h, 10, 20) ? 2 : 0.3),
    groups: { children: 3, family: 2, single: 1, pair: 1 },
  },
  {
    id: "cottages",
    areas: [
      [10, 43, 34.4, 35.6],
      [16, 19, 27.5, 34],
    ],
    lines: [{ from: [8, 38], to: [46, 38], sides: [-3.2, -4.2, 3.4, 4.4] }],
    focus: [26, 31],
    cap: 10,
    weight: (h) => (between(h, 7, 23) ? 1.5 : 0.8),
    groups: { single: 2, family: 1, pair: 4 },
  },
  {
    id: "stable",
    areas: [[-33.5, -31, 3, 15]],
    focus: [-40, 10],
    cap: 5,
    weight: (h) => (between(h, 7, 18) ? 1.5 : 0.5),
    groups: { single: 2, pair: 1, family: 1, children: 1 },
  },
  {
    id: "lot",
    areas: [[30, 35, -12, 12]],
    focus: [37, -5],
    cap: 6,
    weight: (h) => (between(h, 9, 18) ? 1 : 0.1),
    groups: { single: 2, family: 1 },
  },
  {
    id: "cocoa",
    areas: [[29.5, 36, 14.5, 19.5]],
    focus: [35, 20],
    cap: 8,
    weight: (h) => (between(h, 8, 23) ? 3 : 0.3),
    groups: { pair: 3, family: 2, single: 1 },
  },
  {
    id: "snow",
    areas: [[-22, -9, 4, 20]],
    focus: [-17, 16.5],
    cap: 10,
    weight: (h) => (between(h, 8, 20) ? 2.5 : 0.2),
    groups: { children: 3, family: 2 },
  },
  {
    id: "junction",
    areas: [
      [3.2, 6, -22, -19],
      [-25.4, -23, 3, 7],
    ],
    focus: [0, 0],
    cap: 6,
    weight: () => 1,
    groups: { pair: 3, single: 1 },
  },
  {
    // The outer rim of the square, where people stop to look at the tree.
    id: "plaza",
    areas: [[-13, 13, -13, 13]],
    within: (x, z) => between(Math.hypot(x, z), 9.3, 12.6),
    focus: [0, 0],
    cap: 18,
    weight: (h) => (between(h, 10, 23) ? 2.2 : 0.8),
    groups: { single: 2, pair: 3, family: 2, children: 1 },
  },
  {
    // Along the four avenues that run out of the square.
    id: "avenue",
    areas: [],
    lines: [
      { from: [0, 11], to: [0, 24], sides: [-3.2, 3.2, -4.3, 4.3] },
      { from: [0, -11], to: [0, -24], sides: [-3.2, 3.2, -4.3, 4.3] },
      { from: [11, 0], to: [28, 0], sides: [-3.2, 3.2, -4.3, 4.3] },
      { from: [-11, 0], to: [-28, 0], sides: [-3.2, 3.2, -4.3, 4.3] },
    ],
    focus: [0, 0],
    cap: 14,
    weight: (h) => (between(h, 9, 22) ? 1.6 : 0.6),
    groups: { single: 3, pair: 3, family: 1 },
  },
  {
    // Kerbside on the ring street.
    id: "ring",
    areas: [],
    lines: [
      { from: [-26, -25], to: [26, -25], sides: [-3.2, 3.2, -4.3, 4.3] },
      { from: [28, -23], to: [28, 22], sides: [-3.2, 3.2, -4.3, 4.3] },
      { from: [26, 24], to: [-26, 24], sides: [-3.2, 3.2, -4.3, 4.3] },
      { from: [-28, 22], to: [-28, -23], sides: [-3.2, 3.2, -4.3, 4.3] },
    ],
    focus: [0, 0],
    cap: 18,
    weight: (h) => (between(h, 9, 22) ? 1.4 : 0.5),
    groups: { single: 3, pair: 3, family: 2, children: 1 },
  },
  {
    // Leaning on the rail to watch the frozen brook.
    id: "bridge",
    areas: [[-9, 1, 35.5, 40.5]],
    lines: [{ from: [-7, 38], to: [-1, 38], sides: [-0.7, 0.7] }],
    pavement: true,
    focus: [-4, 33],
    cap: 5,
    weight: (h) => (between(h, 9, 21) ? 1.2 : 0.3),
    groups: { single: 2, pair: 3, family: 1 },
  },
  {
    // The workshop yard and the sleigh.
    id: "north",
    areas: [[-12, 12, -33, -19]],
    focus: [0, -28],
    cap: 8,
    weight: (h) => (between(h, 9, 22) ? 1.6 : 0.5),
    groups: { single: 2, pair: 2, family: 2, children: 2 },
  },
];

export interface Agent {
  id: number;
  role: Role;
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** Share of that speed just now; less behind someone slower. */
  pace: number;
  moving: boolean;
  /** Opacity, for arriving and leaving gently. */
  alpha: number;
  state: AgentState;
  pose: Pose;
  prop: Prop | null;
  /** Height off the ground. */
  y: number;
  /** What this villager looks like, the same for as long as they are here. */
  look: Look;
}

/** Choices, not models: each is an index into a palette the renderer owns. */
export interface Look {
  /** Outfit tint; 0 leaves the model's own colours. */
  tint: number;
  /** -1 none. */
  hat: number;
  scarf: number;
  /** Height, as a multiple of the model's. */
  scale: number;
  /** How fast this person idles and walks, around 1. */
  tempo: number;
}

export const LOOKS = { tints: 9, hats: 4, scarves: 6 } as const;

interface Member extends Agent {
  path: Point[];
  spot: Anchor;
  /** Seconds before setting off, so a group walks in file. */
  delay: number;
  blocked: number;
  /** Seconds with somewhere to go and no progress. */
  stalled: number;
}

interface Group {
  kind: GroupKind;
  zone: Zone;
  members: Member[];
  wait: number;
  leaving: boolean;
  act: Act | null;
  /** Keeps walking from place to place instead of settling down. */
  stroller: boolean;
  /** Walks made since the last activity. */
  legs: number;
}

interface Act {
  venue: Venue;
  /** Seconds since it began; negative while the group is still walking there. */
  time: number;
  length: number;
}

export interface Surroundings {
  hour: number;
  /** 0..1 snowfall: heavy snow sends people indoors. */
  snow: number;
  player: Point | null;
  /** True where the camera cannot see. */
  hidden: (x: number, z: number) => boolean;
}

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const offRoad = (p: Point) =>
  ROADS.every(({ points, width }) =>
    points
      .slice(1)
      .every(
        (b, i) => distance(p, project(p, points[i]!, b)) > width / 2 + 0.4,
      ),
  );

const rolesFor = (kind: GroupKind, random: () => number): Role[] => {
  const adult = (): Role => (random() < 0.2 ? "elf" : "resident");
  switch (kind) {
    case "single":
      return [adult()];
    case "pair":
      return [adult(), adult()];
    case "family":
      return random() < 0.5 ? [adult(), "child"] : [adult(), "child", "child"];
    case "children":
      return random() < 0.5 ? ["child", "child"] : ["child", "child", "child"];
    case "choir":
      return ["caroler", "caroler", "caroler", "caroler"].slice(
        0,
        random() < 0.5 ? 3 : 4,
      ) as Role[];
  }
};

export function createPopulation({
  open: initialOpen,
  doors: initialDoors,
  seed,
  maximum,
  crowd,
  goal: initialGoal,
  zones = () => true,
  venues = () => true,
  keepClear = [],
}: {
  open: (x: number, z: number) => boolean;
  /** Building entrances, where people can believably come and go. */
  doors: readonly Point[];
  seed: number;
  maximum: number;
  /** Hold one crowd level, for tests and previews. */
  crowd?: CrowdLevel | undefined;
  /** Villagers wanted right now; change it with `setGoal`. */
  goal?: number | undefined;
  /** What this village stage has open. */
  zones?: (zone: ZoneId) => boolean;
  venues?: (venue: string) => boolean;
  /** Entrances and other things nobody should stand in front of. */
  keepClear?: readonly Point[];
}) {
  let open = initialOpen;
  let doors = initialDoors;
  const random = seededRandom(seed);
  let network = createNetwork(open);
  let goal = initialGoal;
  const range = ([a, b]: readonly [number, number]) => a + random() * (b - a);

  /** Where each venue's parts stand, so that passers-by leave room. */
  const stages = VENUES.flatMap((venue) =>
    [0, 1].map((i): Point => {
      const { x, z } = venue.play(0, i, 3);
      return [x, z];
    }),
  );

  const clear = (x: number, z: number) =>
    keepClear.every((k) => distance(k, [x, z]) > 1.9) &&
    // Doors as the paths see them: the nearest point on the path.
    entrances.every((e) => distance(e.point, [x, z]) > 1.9);
  /** Every standing place a zone offers, on ground that is open right now. */
  const candidates = (zone: Zone): Point[] => {
    const points: Point[] = [];
    for (const [x0, x1, z0, z1] of zone.areas)
      for (let x = x0; x <= x1; x += 0.7)
        for (let z = z0; z <= z1; z += 0.7)
          if (!zone.within || zone.within(x, z)) points.push([x, z]);
    for (const { from, to, sides } of zone.lines ?? []) {
      const length = distance(from, to);
      const [ux, uz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
      for (let d = 0; d <= length; d += 0.7)
        for (const side of sides)
          points.push([
            from[0] + ux * d - uz * side,
            from[1] + uz * d + ux * side,
          ]);
    }
    return points;
  };
  const findSpots = () =>
    new Map<ZoneId, Anchor[]>(
      ZONES.map((zone) => {
        const found: Anchor[] = [];
        for (const [x, z] of candidates(zone)) {
          if (!open(x, z) || !clear(x, z)) continue;
          if (!zone.pavement && !offRoad([x, z])) continue;
          if (stages.some((stage) => distance(stage, [x, z]) < 1)) continue;
          const anchor = network.anchor([x, z]);
          // Anchors sit on the path, which is where the doorsteps are too.
          if (anchor && clear(...anchor.point)) found.push(anchor);
        }
        return [zone.id, found];
      }),
    );
  const findEntrances = () =>
    doors.flatMap((door) => {
      const anchor = open(...door) ? network.anchor(door) : null;
      return anchor ? [anchor] : [];
    });
  let entrances = findEntrances();
  let spots = findSpots();

  /** The station itself, or the closest walkable ground to it. */
  const nearestOpen = (point: Point): Anchor | null => {
    let fallback: Anchor | null = null;
    for (let radius = 0; radius <= 6; radius += 0.4)
      for (let k = 0; k < (radius ? 16 : 1); k++) {
        const angle = (k / 16) * Math.PI * 2;
        const x = point[0] + Math.cos(angle) * radius;
        const z = point[1] + Math.sin(angle) * radius;
        const anchor = open(x, z) ? network.anchor([x, z]) : null;
        if (!anchor) continue;
        // Somewhere to stand that is not in front of a door, if there is any.
        if (clear(...anchor.point)) return anchor;
        fallback ??= anchor;
      }
    return fallback;
  };

  let groups: Group[] = [];
  let nextId = 1;
  let level: CrowdLevel = crowd ?? "normal";
  let phaseLeft = range(POPULATION_CONFIG.phase);
  let arrivalIn = 0;
  let started = false;

  // Asked for many times a frame, and only changes when a group comes or goes.
  let roster: Member[] | null = null;
  const members = () => (roster ??= groups.flatMap((group) => group.members));
  const changed = () => (roster = null);
  const count = (zone?: ZoneId) =>
    groups.reduce(
      (sum, g) =>
        sum +
        (!g.leaving && (!zone || g.zone.id === zone) ? g.members.length : 0),
      0,
    );

  const target = ({ hour, snow }: Surroundings) => {
    // A village stage sets its own crowd; only heavy snow thins it a little.
    if (goal !== undefined)
      return Math.min(maximum, Math.round(goal * (1 - 0.1 * snow)));
    const daypart = between(hour, 6, 10)
      ? 0.7
      : between(hour, 10, 16)
        ? 0.9
        : between(hour, 16, 22)
          ? 1.15
          : 0.25;
    return Math.min(
      maximum,
      Math.round(
        maximum * POPULATION_CONFIG.share[level] * daypart * (1 - 0.3 * snow),
      ),
    );
  };

  /** `size` free standing places close together, away from everyone else. */
  const reserve = (zone: Zone, size: number): Anchor[] | null => {
    const taken = members().map((m) => m.spot.point);
    const free = spots
      .get(zone.id)!
      .filter(({ point }) =>
        taken.every((t) => distance(t, point) >= POPULATION_CONFIG.spacing),
      );
    for (let attempt = 0; attempt < 6 && free.length; attempt++) {
      const first = free[Math.floor(random() * free.length)]!;
      const chosen = [first];
      for (const next of [...free].sort(
        (a, b) =>
          distance(a.point, first.point) - distance(b.point, first.point),
      )) {
        if (chosen.length === size) break;
        if (
          chosen.every(
            (c) => distance(c.point, next.point) >= POPULATION_CONFIG.spacing,
          )
        )
          chosen.push(next);
      }
      if (
        chosen.length === size &&
        chosen.every((c) => distance(c.point, first.point) < 4.5)
      )
        return chosen;
    }
    return null;
  };

  const pickZone = (
    around: Surroundings,
    size: number | null,
    except?: ZoneId,
    kind?: GroupKind,
  ): Zone | null => {
    const weighted = ZONES.map((zone) => {
      const room = zone.cap - count(zone.id);
      let weight =
        zone.id === except || !zones(zone.id) ? 0 : zone.weight(around.hour);
      if (size !== null && room < size) weight = 0;
      if (size === null && room < 1) weight = 0;
      // The bigger the crowd, the more of it is at the tree and the sleigh.
      if (
        goal !== undefined &&
        ["square", "plaza", "choir", "north"].includes(zone.id)
      )
        weight *= 1 + goal / 70;
      // Festive moments gather at the tree; elsewhere stays calm.
      if (level === "festive" && (zone.id === "square" || zone.id === "choir"))
        weight *= 2.5;
      if (around.player && distance(around.player, zone.focus) < 25)
        weight *= 1.3;
      // Better somewhere with something for this group to do.
      if (
        kind &&
        !VENUES.some(
          (venue) =>
            venue.zone === zone.id &&
            venue.kinds.includes(kind) &&
            venue.weight(around.hour, level === "festive") > 0,
        )
      )
        weight *= 0.2;
      return { zone, weight: weight * (room / zone.cap) };
    });
    let roll = random() * weighted.reduce((sum, w) => sum + w.weight, 0);
    for (const { zone, weight } of weighted) {
      roll -= weight;
      if (weight > 0 && roll <= 0) return zone;
    }
    return null;
  };

  const faceAll = (group: Group) => {
    const centre: Point = [
      group.members.reduce((s, m) => s + m.x, 0) / group.members.length,
      group.members.reduce((s, m) => s + m.z, 0) / group.members.length,
    ];
    for (const member of group.members) {
      const [x, z] =
        group.kind === "choir" || group.members.length === 1
          ? group.zone.focus
          : centre;
      member.heading = Math.atan2(x - member.x, z - member.z);
    }
  };

  const setOff = (group: Group, goals: readonly Anchor[]) => {
    group.members.forEach((member, i) => {
      if (member.prop === "cookie") member.prop = null;
      const goal = goals[i % goals.length]!;
      const way = network.route(member.spot, goal).slice(1);
      // Finish the leg in hand (or step back to where it began) first, so
      // that nobody cuts across a building to join the new route.
      const [x, z] = member.spot.point;
      member.path = member.path.length
        ? [...member.path, ...way]
        : distance([member.x, member.z], member.spot.point) > 0.1
          ? [[x, z], ...way]
          : way;
      member.spot = goal;
      member.delay = i * 0.8;
    });
  };

  const lookFor = (role: Role): Look => ({
    tint: random() < 0.1 ? 0 : 1 + Math.floor(random() * (LOOKS.tints - 1)),
    hat:
      role === "caroler" || random() < 0.45
        ? -1
        : Math.floor(random() * LOOKS.hats),
    scarf: random() < 0.4 ? -1 : Math.floor(random() * LOOKS.scarves),
    scale: (role === "child" ? 0.96 : 0.93) + random() * 0.14,
    tempo: 0.82 + random() * 0.36,
  });

  const arrive = (around: Surroundings, instantly: boolean) => {
    const missing = target(around) - count();
    const zone = pickZone(around, null);
    if (!zone || missing <= 0) return;
    const kinds = Object.entries(zone.groups) as [GroupKind, number][];
    let roll = random() * kinds.reduce((s, [, w]) => s + w, 0);
    const kind = (kinds.find(([, w]) => (roll -= w) <= 0) ?? kinds[0]!)[0];
    const roles = rolesFor(kind, random);
    const room = Math.min(zone.cap - count(zone.id), maximum - count());
    const size = Math.min(roles.length, room);
    if (size < 1 || (kind === "choir" && size < 3)) return;
    const goals = reserve(zone, size);
    if (!goals) return;

    const far = (p: Point) =>
      !around.player || distance(p, around.player) > POPULATION_CONFIG.privacy;
    // Out of sight the group is simply already there; otherwise it walks out
    // of a doorway, preferably one the camera cannot see.
    const unseen = goals.every(
      ({ point }) => around.hidden(...point) && far(point),
    );
    const inPlace = instantly || unseen;
    const usable = entrances.filter(({ point }) => far(point));
    const secluded = usable.filter(({ point }) => around.hidden(...point));
    const pool = secluded.length ? secluded : usable;
    const door = pool[Math.floor(random() * pool.length)];
    if (!inPlace && !door) return;

    // Groups arriving together do not come out of the door in a queue.
    const comeOutAfter = random() * 5;
    const walking = groups.reduce(
      (n, g) => n + (g.stroller ? g.members.length : 0),
      0,
    );
    const stroller =
      kind !== "choir" &&
      walking < (count() + size) * POPULATION_CONFIG.strollers;
    const group: Group = {
      kind,
      zone,
      leaving: false,
      act: null,
      stroller,
      // Coming out of a doorway is a walk in itself.
      legs: inPlace ? 0 : 1,
      wait: 1 + random() * 6,
      members: roles.slice(0, size).map((role, i) => {
        const goal = goals[i]!;
        const [x, z] = inPlace ? goal.point : door!.point;
        return {
          id: nextId++,
          role,
          x,
          z,
          heading: 0,
          speed: (role === "child" ? 1.5 : 1.15) + random() * 0.25,
          pace: 1,
          moving: false,
          alpha: inPlace ? 1 : 0,
          state: inPlace ? "idle" : "walking",
          pose: "none",
          prop: null,
          y: 0,
          look: lookFor(role),
          path: inPlace ? [] : network.route(door!, goal).slice(1),
          spot: goal,
          delay: inPlace ? 0 : i * 0.8 + comeOutAfter,
          blocked: 0,
          stalled: 0,
        };
      }),
    };
    if (inPlace) faceAll(group);
    groups.push(group);
    changed();
    // Nobody waits about to begin a walk: at first they are already under way.
    if (stroller && inPlace) {
      if (travel(group, around)) group.legs = 1;
      if (instantly) {
        const lead = random() * 8;
        for (const member of group.members) advance(member, lead, 1);
      }
      group.members.forEach((member, i) => (member.delay = i * 0.6));
    }
  };

  /** Off to somewhere else; failing that, another spot close by. */
  const travel = (group: Group, around: Surroundings): boolean => {
    const size = group.members.length;
    for (let attempt = 0; attempt < 5; attempt++) {
      // The choir promenades to the square and back between carols. When
      // there is no room there, anywhere will do; last of all, close by.
      const promenade = ZONES.find(
        ({ id }) => id === (group.zone.id === "choir" ? "square" : "choir"),
      )!;
      const zone =
        attempt === 4
          ? group.zone
          : group.kind === "choir" &&
              zones(promenade.id) &&
              attempt < 2 &&
              promenade.cap - count(promenade.id) >= size
            ? promenade
            : pickZone(around, size, group.zone.id, group.kind);
      const goals = zone && reserve(zone, size);
      if (!zone || !goals) continue;
      group.zone = zone;
      setOff(group, goals);
      return true;
    }
    return false;
  };

  /**
   * Moves a walker `seconds` further along its path, never past the last
   * `keep` waypoints.
   */
  const advance = (member: Member, seconds: number, keep = 0) => {
    let left = member.speed * seconds;
    while (left > 0 && member.path.length > keep) {
      const next = member.path[0]!;
      const gap = distance([member.x, member.z], next);
      const part = Math.min(1, left / (gap || 1));
      member.x += (next[0] - member.x) * part;
      member.z += (next[1] - member.z) * part;
      left -= gap;
      if (part === 1 || gap === 0) member.path.shift();
    }
  };

  const sendHome = (around: Surroundings) => {
    const staying = groups.filter((g) => !g.leaving);
    const shut = staying.filter((g) => !zones(g.zone.id));
    const unseen = staying.filter((g) =>
      g.members.every((m) => around.hidden(m.x, m.z)),
    );
    const pool = shut.length ? shut : unseen.length ? unseen : staying;
    const group = pool[Math.floor(random() * pool.length)];
    if (!group || !entrances.length) return;
    finish(group);
    group.leaving = true;
    if (group.members.every((m) => around.hidden(m.x, m.z))) {
      groups = groups.filter((g) => g !== group);
      changed();
      return;
    }
    const from = group.members[0]!.spot.point;
    const door = [...entrances].sort(
      (a, b) => distance(a.point, from) - distance(b.point, from),
    )[0]!;
    setOff(group, [door]);
  };

  /** Venues that can take this group now, and how much each is wanted. */
  const offers = (group: Group, around: Surroundings) => {
    const taken = new Set(groups.map((g) => g.act?.venue.id));
    return VENUES.flatMap((venue) => {
      const weight = venue.weight(around.hour, level === "festive");
      return venues(venue.id) &&
        venue.zone === group.zone.id &&
        venue.kinds.includes(group.kind) &&
        !taken.has(venue.id) &&
        weight > 0
        ? [{ venue, weight }]
        : [];
    });
  };

  const perform = (member: Member, moment: Moment, dt: number) => {
    const [dx, dz] = [moment.x - member.x, moment.z - member.z];
    const gap = Math.hypot(dx, dz);
    // Ease between stations; never jump.
    const step = Math.min(gap, member.speed * 2.2 * dt);
    if (gap > 0.001) {
      member.x += (dx / gap) * step;
      member.z += (dz / gap) * step;
    }
    const arriving = gap - step > 0.25;
    member.moving = arriving || Boolean(moment.moving);
    member.heading = arriving ? Math.atan2(dx, dz) : moment.heading;
    member.state = arriving ? "walking" : moment.state;
    member.pose = arriving ? "none" : moment.pose;
    member.prop = moment.prop ?? null;
    member.y = arriving ? 0 : (moment.y ?? 0);
  };

  /** Starts an activity: walk to the nearest open ground, then take places. */
  const begin = (group: Group, venue: Venue, instantly: boolean) => {
    const length = range(venue.duration);
    const n = group.members.length;
    const act = {
      venue,
      time: instantly ? random() * length * 0.5 : -1,
      length,
    };
    group.act = act;
    group.members.forEach((member, i) => {
      const station = venue.play(0, i, n);
      const goal = nearestOpen([station.x, station.z]);
      if (!goal) return;
      if (instantly) {
        const moment = venue.play(act.time, i, n);
        [member.x, member.z] = [moment.x, moment.z];
        member.path = [];
        perform(member, moment, 0);
      } else {
        member.path = network.route(member.spot, goal).slice(1);
        member.delay = i * 0.6;
      }
      member.spot = goal;
    });
  };

  const finish = (group: Group) => {
    if (!group.act) return;
    group.act = null;
    for (const member of group.members) {
      // Shoppers keep their bags on the way home.
      member.prop = member.prop === "bag" ? "bag" : null;
      member.pose = member.prop ? "carry" : "none";
      member.state = "idle";
      member.y = 0;
      member.path = [member.spot.point];
      member.delay = 0;
    }
    group.wait = 1 + random() * 3;
  };

  const act = (group: Group, dt: number) => {
    const current = group.act!;
    if (current.time < 0) {
      // Still on the way there.
      if (group.members.some((m) => m.path.length)) return;
      current.time = 0;
    }
    current.time += dt;
    if (current.time > current.length) return finish(group);
    group.members.forEach((member, i) =>
      perform(
        member,
        current.venue.play(current.time, i, group.members.length),
        dt,
      ),
    );
  };

  const takeUp = (group: Group, around: Surroundings, instantly: boolean) => {
    const choices = offers(group, around);
    let roll = random() * choices.reduce((s, c) => s + c.weight, 0);
    const choice = choices.find((c) => (roll -= c.weight) <= 0);
    if (choice) begin(group, choice.venue, instantly);
    return Boolean(choice);
  };

  /**
   * After a rest: walk somewhere, then do something there, then walk again.
   * Strollers take in two places between activities.
   */
  const wander = (group: Group, around: Surroundings) => {
    if (
      group.legs >= (group.stroller ? 2 : 1) &&
      takeUp(group, around, false)
    ) {
      group.legs = 0;
      return;
    }
    if (travel(group, around)) group.legs++;
    // Spent standing once they arrive (or until another try).
    group.wait = group.stroller ? 0.5 + random() * 3 : 3 + random() * 7;
  };

  const inTheWay = (
    member: Member,
    dx: number,
    dz: number,
    p: Point,
    reach: number,
  ) => {
    const [ox, oz] = [p[0] - member.x, p[1] - member.z];
    const gap = Math.hypot(ox, oz);
    return gap < reach && gap > 0.001 && (ox * dx + oz * dz) / gap > 0.6;
  };

  const walk = (member: Member, dt: number, around: Surroundings) => {
    member.moving = false;
    member.pace = 1;
    if (member.delay > 0) {
      member.delay -= dt;
      return;
    }
    // Waypoints already underfoot.
    while (
      member.path[0] &&
      distance([member.x, member.z], member.path[0]) < 0.001
    )
      member.path.shift();
    const next = member.path[0];
    if (!next) return;
    const gap = distance([member.x, member.z], next);
    const [ux, uz] = [(next[0] - member.x) / gap, (next[1] - member.z) / gap];
    member.heading = Math.atan2(ux, uz);
    // Wait a moment for the player, then squeeze past.
    if (around.player && inTheWay(member, ux, uz, around.player, 0.8)) {
      if (member.blocked < 2) {
        member.blocked += dt;
        return;
      }
    } else member.blocked = 0;
    // Behind another villager, ease off. Stopping dead and starting again
    // every few frames is what left their legs still.
    for (const other of members()) {
      const p: Point = [other.x, other.z];
      if (other.id >= member.id || other.alpha === 0) continue;
      if (!inTheWay(member, ux, uz, p, 1.2)) continue;
      const room = (distance([member.x, member.z], p) - 0.5) / 0.7;
      member.pace = Math.min(member.pace, Math.max(0.45, room));
    }
    member.moving = true;
    advance(member, dt * member.pace);
  };

  /** Should a walk ever stop making progress, give it up and go elsewhere. */
  const recover = (member: Member, dt: number) => {
    if (member.moving || member.delay > 0 || !member.path.length) {
      member.stalled = 0;
      return;
    }
    member.stalled += dt;
    if (member.stalled < 6) return;
    member.stalled = 0;
    member.path = [];
    member.spot = nearestOpen([member.x, member.z]) ?? member.spot;
  };

  /**
   * Walkers ease around anyone they would otherwise pass through. Only people
   * on the move give way; those standing or performing keep their places.
   */
  const separate = () => {
    const all = members();
    for (const group of groups) {
      // Performers and dancers stand close on purpose.
      if (group.act) continue;
      for (const a of group.members) {
        if (!a.moving || a.alpha === 0 || a.delay > 0 || !a.path.length)
          continue;
        for (const b of all) {
          if (a === b || b.alpha === 0) continue;
          const [dx, dz] = [a.x - b.x, a.z - b.z];
          const gap = Math.hypot(dx, dz);
          if (gap >= 0.55 || gap === 0 || group.members.includes(b)) continue;
          // Passing another walker, share the give; passing someone still,
          // take all of it.
          const give = ((0.55 - gap) * (b.moving ? 0.5 : 1)) / gap;
          const [x, z] = [a.x + dx * give, a.z + dz * give];
          if (open(x, z)) [a.x, a.z] = [x, z];
        }
      }
    }
  };

  const greeted = new Map<number, number>();
  let clock = 0;
  /** Walkers from different groups wave as they pass. */
  const greet = () => {
    const walkers = groups.flatMap((g) =>
      g.act ? [] : g.members.filter((m) => m.alpha === 1),
    );
    for (const a of walkers) {
      const until = greeted.get(a.id) ?? -Infinity;
      if (clock < until) {
        if (!a.prop) a.pose = "wave";
        continue;
      }
      if (!a.moving || clock < until + 20) continue;
      const friend = walkers.find(
        (b) =>
          b !== a &&
          b.moving &&
          Math.cos(a.heading - b.heading) < -0.5 &&
          distance([a.x, a.z], [b.x, b.z]) < 3.5,
      );
      if (friend) {
        greeted.set(a.id, clock + 1.6);
        greeted.set(friend.id, clock + 1.6);
      }
    }
  };

  /** Take turns talking, then laugh together; a lone villager has a bite. */
  const chatter = (group: Group) => {
    const n = group.members.length;
    const t = clock + (group.members[0]?.id ?? 0) * 1.7;
    group.members.forEach((member, i) => {
      if (member.prop === "bag") return void (member.pose = "carry");
      if (n === 1) {
        // Each lone villager has their own way of passing the time.
        const style = member.id % 5;
        const cycle = t % 14;
        const eating = style < 2 && cycle < 5;
        const looking = style === 2 && cycle < 6;
        member.prop = eating ? "cookie" : looking ? "camera" : null;
        member.pose = eating
          ? "eat"
          : looking
            ? "photo"
            : style === 3 && cycle < 4
              ? "clap"
              : style === 4 && cycle < 5
                ? "wave"
                : "none";
        return;
      }
      const turn = t % 10;
      member.pose =
        turn > 7 ? "laugh" : Math.floor(t / 2.4) % n === i ? "talk" : "none";
    });
  };

  const step = (dt: number, around: Surroundings) => {
    clock += dt;
    if (!crowd) {
      phaseLeft -= dt;
      if (phaseLeft <= 0) {
        phaseLeft = range(POPULATION_CONFIG.phase);
        const roll = random();
        level =
          roll < 0.4
            ? "quiet"
            : roll < 0.85 || level === "festive"
              ? "normal"
              : "festive";
      }
    }
    if (!started) {
      started = true;
      for (let i = 0; i < maximum && count() < target(around); i++)
        arrive(around, true);
      for (const group of groups)
        if (!group.stroller) takeUp(group, around, true);
    }
    arrivalIn -= dt;
    if (arrivalIn <= 0) {
      const want = target(around);
      const gap = want - count();
      // A village far from its crowd, either way, changes quickly; one at it, slowly.
      arrivalIn =
        (POPULATION_CONFIG.arrivalGap * (0.6 + random())) /
        (1 + Math.abs(gap) / 6);
      arrivalIn = Math.max(arrivalIn, 0.2);
      if (gap > 0)
        for (let i = 0; i < Math.min(3, 1 + Math.floor(gap / 12)); i++)
          if (count() < want) arrive(around, false);
      if (gap < -1)
        for (let i = 0; i < Math.min(4, Math.ceil(-gap / 5)); i++)
          if (count() > want + 1) sendHome(around);
    }

    const fade = dt / POPULATION_CONFIG.fadeSeconds;
    for (const group of groups) {
      if (group.act) act(group, dt);
      for (const member of group.members) {
        if (!group.act || group.act.time < 0) {
          walk(member, dt, around);
          recover(member, dt);
          member.state = member.path.length ? "walking" : "idle";
          if (member.path.length) member.pose = member.prop ? "carry" : "none";
        }
        const gone = group.leaving && member.path.length === 0;
        const waiting = member.delay > 0 && member.alpha === 0;
        member.alpha = gone
          ? Math.max(0, member.alpha - fade)
          : waiting
            ? 0
            : Math.min(1, member.alpha + fade);
      }
      if (group.leaving || group.act) continue;
      if (group.members.some((m) => m.path.length)) continue;
      // Just arrived, or resting.
      faceAll(group);
      chatter(group);
      group.wait -= dt;
      if (group.wait <= 0) wander(group, around);
    }
    separate();
    greet();
    const before = groups.length;
    groups = groups.filter(
      (g) => !g.leaving || g.members.some((m) => m.alpha > 0),
    );
    if (groups.length !== before) changed();
  };

  /**
   * The ground has changed (a stage built or cleared a plot): find the
   * standing places again, and let go of anyone whose place is now a wall.
   */
  const rebuild = (next: {
    open: (x: number, z: number) => boolean;
    doors: readonly Point[];
  }) => {
    open = next.open;
    doors = next.doors;
    network = createNetwork(open);
    entrances = findEntrances();
    spots = findSpots();
    for (const group of groups)
      for (const member of group.members) {
        const here = member.spot.point;
        const anchor = open(...here) ? network.anchor(here) : nearestOpen(here);
        member.path = [];
        member.delay = 0;
        if (anchor) member.spot = anchor;
        else member.alpha = 0;
      }
    // Anyone left inside something solid simply is not there any more.
    groups = groups.filter((g) => g.members.every((m) => open(m.x, m.z)));
    for (const group of groups) {
      group.act = null;
      group.wait = 1 + random() * 3;
    }
    changed();
  };

  return {
    step,
    rebuild,
    /** Villagers wanted from now on; the crowd moves towards it. */
    setGoal: (next: number | undefined) => {
      goal = next === undefined ? undefined : Math.max(0, Math.round(next));
    },
    get goal() {
      return goal;
    },
    get agents(): readonly Agent[] {
      return members();
    },
    get level() {
      return level;
    },
    get groups(): readonly {
      kind: GroupKind;
      zone: { id: ZoneId };
      members: readonly Agent[];
      leaving: boolean;
      stroller: boolean;
      act: { venue: { id: string }; time: number } | null;
    }[] {
      return groups;
    },
    spotsIn: (zone: ZoneId) => spots.get(zone)!,
    entrances,
    network,
  };
}

export type Population = ReturnType<typeof createPopulation>;
