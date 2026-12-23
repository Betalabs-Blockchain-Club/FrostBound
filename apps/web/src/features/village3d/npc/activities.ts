import type { Point } from "../townPlan.js";
import type { GroupKind, ZoneId } from "./population.js";

/**
 * What villagers do. Each venue is a place with a choreography: given the time
 * since it started and a villager's part in it, where they are and what their
 * body and hands are doing. Pure data and maths, no rendering.
 */

export type ActivityState = "working" | "interacting" | "resting";

export type Pose =
  | "none"
  | "talk"
  | "wave"
  | "cheer"
  | "reach"
  | "offer"
  | "carry"
  | "bend"
  | "drink"
  | "photo"
  | "sing"
  | "bow"
  | "skate"
  | "fall"
  | "throw"
  | "angel"
  | "sit"
  | "sitEat"
  | "pet"
  | "laugh"
  | "clap"
  | "dance"
  | "eat";

export type Prop =
  | "gift"
  | "ornament"
  | "bag"
  | "cup"
  | "jug"
  | "camera"
  | "log"
  | "hay"
  | "brush"
  | "snowball"
  | "songbook"
  | "wreath"
  | "cookie";

export interface Moment {
  x: number;
  z: number;
  /** Radians; `atan2(dx, dz)`, matching the walkers. */
  heading: number;
  state: ActivityState;
  pose: Pose;
  prop?: Prop | undefined;
  /** Legs are stepping. */
  moving?: boolean;
  /** Height off the ground, for sitting. */
  y?: number;
}

export interface Venue {
  id: string;
  zone: ZoneId;
  kinds: readonly GroupKind[];
  /** Seconds, chosen per performance. */
  duration: readonly [number, number];
  weight: (hour: number, festive: boolean) => number;
  /** Part `i` of `n`, `t` seconds in. */
  play: (t: number, i: number, n: number) => Moment;
}

const facing = (from: Point, to: Point) =>
  Math.atan2(to[0] - from[0], to[1] - from[1]);

const at = (
  point: Point,
  look: Point,
  state: ActivityState,
  pose: Pose,
  prop?: Prop,
): Moment => ({
  x: point[0],
  z: point[1],
  heading: facing(point, look),
  state,
  pose,
  prop,
});

/** Which part of a repeating cycle `t` falls in. */
const beat = (t: number, period: number, parts: number) =>
  Math.floor(((t % period) / period) * parts);

const often = (weight: number, festiveBoost = 1) => {
  return (_hour: number, festive: boolean) =>
    festive ? weight * festiveBoost : weight;
};
const hours =
  (from: number, to: number, weight: number, festiveBoost = 1) =>
  (hour: number, festive: boolean) =>
    hour >= from && hour < to ? often(weight, festiveBoost)(hour, festive) : 0;

/** Trimming the tree: take an ornament, hang it, admire it. */
const decorateTree: Venue = {
  id: "decorate-tree",
  zone: "square",
  kinds: ["pair", "family"],
  duration: [30, 55],
  weight: often(2, 2),
  play: (t, i) => {
    const angle = 3.25 + i * 1.35;
    const spot: Point = [Math.cos(angle) * 4.5, Math.sin(angle) * 4.5];
    const part = beat(t + i * 2, 8, 4);
    return part === 0
      ? at(spot, [0, 0], "working", "bend", "ornament")
      : part < 3
        ? at(spot, [0, 0], "working", "reach", "ornament")
        : at(spot, [0, 0], "interacting", "cheer");
  },
};

const familyPhoto: Venue = {
  id: "family-photo",
  zone: "square",
  kinds: ["family", "pair"],
  duration: [18, 30],
  weight: often(1.5, 2),
  play: (t, i) => {
    const camera: Point = [0.3, 8.3];
    if (i === 0) {
      return at(camera, [0.3, 5.6], "working", "photo", "camera");
    }
    const spot: Point = [-0.9 + (i - 1) * 1.2, 5.6];
    return at(
      spot,
      camera,
      "interacting",
      beat(t, 9, 3) === 2 ? "cheer" : "wave",
    );
  },
};

const giftExchange: Venue = {
  id: "gift-exchange",
  zone: "square",
  kinds: ["pair"],
  duration: [16, 28],
  weight: often(1.5, 2),
  play: (t, i) => {
    const spots: Point[] = [
      [6.2, -3.2],
      [6.2, -4.6],
    ];
    const giver = beat(t, 12, 2);
    const handing = t % 6 > 3.5;
    const holds = handing ? 1 - giver : giver;
    return at(
      spots[i]!,
      spots[1 - i]!,
      "interacting",
      handing ? "offer" : i === holds ? "carry" : "talk",
      i === holds ? "gift" : undefined,
    );
  },
};

const chase: Venue = {
  id: "chase",
  zone: "square",
  kinds: ["children"],
  duration: [20, 40],
  weight: hours(8, 21, 2),
  play: (t, i, n) => {
    const angle = t * 1.1 + (i / n) * Math.PI * 2;
    const x = -5.8 + Math.cos(angle) * 1.5;
    const z = 0.2 + Math.sin(angle) * 1.5;
    return {
      x,
      z,
      heading: Math.atan2(-Math.sin(angle), Math.cos(angle)),
      state: "interacting",
      pose: i === beat(t, 4 * n, n) ? "cheer" : "none",
      moving: true,
    };
  },
};

const bench = (id: string, x: number, z: number): Venue => ({
  id,
  zone: "square",
  kinds: ["single", "pair"],
  duration: [18, 45],
  weight: often(0.8),
  play: (t, i) => {
    const out = Math.atan2(-x, -z);
    // Two share the seat, side by side along it.
    const side = (i - 0.35) * 0.75;
    const eating = beat(t + i * 4, 12, 2) === 1;
    return {
      x: x + Math.cos(out) * side,
      z: z - Math.sin(out) * side,
      heading: out,
      state: "resting",
      pose: eating ? "sitEat" : "sit",
      prop: eating ? (i ? "cup" : "cookie") : undefined,
      y: 0.02,
    };
  },
});

const choir: Venue = {
  id: "carols",
  zone: "choir",
  kinds: ["choir"],
  duration: [45, 80],
  weight: often(3, 2),
  play: (t, i) => {
    const audience: Point = [-10, -9.5];
    const spots: Point[] = [
      [-6.6, -5],
      [-5.4, -6.1],
      [-7.7, -3.9],
      [-4.4, -7.2],
    ];
    // A verse, clapping, a dance, then a bow: all together.
    const part = t % 24;
    const pose =
      part < 10 ? "sing" : part < 15 ? "clap" : part < 21 ? "dance" : "bow";
    return at(
      spots[i]!,
      audience,
      "working",
      pose,
      pose === "sing" ? "songbook" : undefined,
    );
  },
};

/** A vendor behind a table, and customers who browse, buy and chat. */
const stall = (
  id: string,
  zone: ZoneId,
  vendor: Point,
  buyers: readonly Point[],
  goods: Prop,
  takeaway: Prop,
  weight: Venue["weight"],
): Venue => ({
  id,
  zone,
  kinds: ["pair", "family"],
  duration: [30, 60],
  weight,
  play: (t, i) => {
    if (i === 0) {
      const part = beat(t, 9, 3);
      return at(
        vendor,
        buyers[0]!,
        "working",
        part === 0 ? "bend" : part === 1 ? "offer" : "talk",
        part === 2 ? undefined : goods,
      );
    }
    const spot = buyers[(i - 1) % buyers.length]!;
    const served = beat(t, 9 * 2, 2) >= 1;
    if (!served)
      return at(
        spot,
        vendor,
        "interacting",
        beat(t + i, 5, 2) ? "talk" : "none",
      );
    const sip = takeaway === "cup" && beat(t + i * 2, 6, 2) === 1;
    return at(spot, vendor, "resting", sip ? "drink" : "carry", takeaway);
  },
});

const skate: Venue = {
  id: "skating",
  zone: "rink",
  kinds: ["children", "family"],
  duration: [30, 60],
  weight: hours(9, 21, 3, 1.5),
  play: (t, i) => {
    const speed = 0.75;
    const angle = t * speed + i * 1.8;
    const [x, z] = [-30 + Math.cos(angle) * 2.3, 32.8 + Math.sin(angle) * 0.8];
    const heading = Math.atan2(-Math.sin(angle) * 2.6, Math.cos(angle) * 1.2);
    // Now and then one tumbles, and the others stop beside them to help.
    const fallen = beat(t, 14, 1) === 0 && t % 14 > 9;
    if (fallen) {
      const who = Math.floor(t / 14) % 2;
      const stop = Math.floor(t / 14) * 14 + 9;
      const theirs = stop * speed + who * 1.8;
      const spot: Point = [
        -30 + Math.cos(theirs) * 2.3,
        32.8 + Math.sin(theirs) * 0.8,
      ];
      if (i === who) return at(spot, [-30, 32.6], "resting", "fall");
      if (i === (who + 1) % 2 && t % 14 > 10.5)
        return at([spot[0] + 0.75, spot[1]], spot, "interacting", "offer");
    }
    return {
      x,
      z,
      heading,
      state: "interacting",
      pose: "skate",
    };
  },
};

const rinkside: Venue = {
  id: "rinkside",
  zone: "rink",
  kinds: ["single", "pair"],
  duration: [20, 45],
  weight: hours(9, 21, 1),
  play: (t, i) =>
    at(
      [-25.2, 31.4 + i * 1.3],
      [-30, 32.6],
      "resting",
      beat(t + i * 3, 11, 4) === 0
        ? "cheer"
        : beat(t + i * 3, 11, 4) === 1
          ? "talk"
          : "none",
    ),
};

const decorateDoor: Venue = {
  id: "decorate-door",
  zone: "cottages",
  kinds: ["single", "pair"],
  duration: [25, 50],
  weight: hours(8, 20, 2, 1.5),
  play: (t, i) => {
    const door: Point = [12 + i * 1.3, 33];
    const spot: Point = [door[0], 34.7];
    const part = beat(t + i * 4, 9, 3);
    return at(spot, door, "working", part === 0 ? "bend" : "reach", "wreath");
  },
};

const firewood: Venue = {
  id: "firewood",
  zone: "cottages",
  kinds: ["single"],
  duration: [30, 55],
  weight: often(2),
  play: (t) => {
    const pile: Point = [27, 35.1];
    const door: Point = [36, 35.1];
    const leg = 8;
    const phase = t % (leg * 2 + 4);
    if (phase < 2) return at(pile, [27, 33], "working", "bend", "log");
    if (phase < 2 + leg) {
      const x = pile[0] + ((phase - 2) / leg) * (door[0] - pile[0]);
      return {
        ...at([x, pile[1]], door, "working", "carry", "log"),
        moving: true,
      };
    }
    if (phase < 4 + leg) return at(door, [36, 33], "working", "bend", "log");
    const x = door[0] - ((phase - 4 - leg) / leg) * (door[0] - pile[0]);
    return { ...at([x, door[1]], pile, "working", "none"), moving: true };
  },
};

const neighbours: Venue = {
  id: "neighbours",
  zone: "cottages",
  kinds: ["pair"],
  duration: [14, 30],
  weight: often(3),
  play: (t, i) => {
    const spots: Point[] = [
      [20.5, 35],
      [22.3, 35],
    ];
    const pose = t < 3 ? "wave" : beat(t + i * 3, 6, 2) ? "talk" : "none";
    return at(spots[i]!, spots[1 - i]!, "interacting", pose);
  },
};

const stableCare: Venue = {
  id: "reindeer-care",
  zone: "stable",
  kinds: ["single", "pair", "family", "children"],
  duration: [25, 55],
  weight: hours(7, 20, 3),
  play: (t, i) => {
    const spot: Point = [-34, 7 + i * 2];
    const reindeer: Point = [-35.8, 7 + i * 2];
    const part = beat(t + i * 5, 15, 3);
    return part === 0
      ? at(spot, reindeer, "working", "offer", "hay")
      : part === 1
        ? at(spot, reindeer, "interacting", "pet")
        : at(spot, reindeer, "working", "pet", "brush");
  },
};

/** Roll snow, lift the head on, then stand back and cheer. */
export const SNOWMAN_SITE: Point = [-17, 16.5];
export const SNOWMAN_PERIOD = 30;
const buildSnowman: Venue = {
  id: "build-snowman",
  zone: "snow",
  kinds: ["children", "family"],
  duration: [32, 58],
  weight: hours(8, 20, 3),
  play: (t, i, n) => {
    const angle = (i / n) * Math.PI * 2 + 0.6;
    const spot: Point = [
      SNOWMAN_SITE[0] + Math.cos(angle) * 1.15,
      SNOWMAN_SITE[1] + Math.sin(angle) * 1.15,
    ];
    const age = t % SNOWMAN_PERIOD;
    return age < 18
      ? at(spot, SNOWMAN_SITE, "working", beat(t + i, 4, 2) ? "bend" : "offer")
      : age < 24
        ? at(
            spot,
            SNOWMAN_SITE,
            "working",
            "reach",
            i === 0 ? "snowball" : undefined,
          )
        : at(spot, SNOWMAN_SITE, "interacting", "cheer");
  },
};

export const THROW_PERIOD = 2.4;
export const SNOWBALL_FIGHT: readonly Point[] = [
  [-20, 5],
  [-15, 4.4],
  [-19.6, 2.8],
  [-15.4, 7],
];
const snowballFight: Venue = {
  id: "snowball-fight",
  zone: "snow",
  kinds: ["children", "family"],
  duration: [20, 40],
  weight: hours(8, 20, 2.5),
  play: (t, i) => {
    const phase = (t + i * 0.7) % THROW_PERIOD;
    return at(
      SNOWBALL_FIGHT[i]!,
      SNOWBALL_FIGHT[i ^ 1]!,
      "interacting",
      phase < 0.8 ? "bend" : phase < 1.6 ? "throw" : "none",
      phase < 1.3 ? "snowball" : undefined,
    );
  },
};

const snowAngels: Venue = {
  id: "snow-angels",
  zone: "snow",
  kinds: ["children"],
  duration: [18, 30],
  weight: hours(8, 19, 1.5),
  play: (t, i) => {
    const spot: Point = [-10 - i * 2.2, 19];
    return t % 14 < 11
      ? at(spot, [spot[0], 25], "resting", "angel")
      : at(spot, [spot[0], 25], "interacting", "cheer");
  },
};

/** Friends stopping at a junction: a wave, then a chat. */
const meet = (id: string, a: Point, b: Point): Venue => ({
  id,
  zone: "junction",
  kinds: ["pair"],
  duration: [10, 24],
  weight: often(2),
  play: (t, i) =>
    at(
      i ? b : a,
      i ? a : b,
      "interacting",
      t < 2.5 ? "wave" : beat(t + i * 2.5, 5, 2) ? "talk" : "none",
    ),
});

/** Children and families dancing by the tree. */
const dance: Venue = {
  id: "dance",
  zone: "square",
  kinds: ["family", "children"],
  duration: [20, 36],
  weight: often(2, 2),
  play: (t, i, n) => {
    const angle = (i / n) * Math.PI * 2;
    const spot: Point = [
      -0.5 + Math.cos(angle) * 1.1,
      6.4 + Math.sin(angle) * 1.1,
    ];
    return at(spot, [-0.5, 6.4], "interacting", t % 9 < 6 ? "dance" : "clap");
  },
};

export const VENUES: readonly Venue[] = [
  dance,
  decorateTree,
  familyPhoto,
  giftExchange,
  chase,
  bench("bench-west", -10.5, 4.2),
  bench("bench-east", 10.5, -4.2),
  bench("bench-south", 4.2, 10.5),
  bench("bench-north", -4.2, -10.5),
  choir,
  stall(
    "market-stall",
    "market",
    [-33.4, -5.5],
    [
      [-31.6, -5.5],
      [-31.6, -4],
      [-31.6, -7],
    ],
    "gift",
    "bag",
    hours(9, 19, 3, 1.5),
  ),
  stall(
    "cocoa",
    "cocoa",
    [32.5, 19.6],
    [
      [30.8, 19.6],
      [30.8, 21],
      [30.8, 18.2],
    ],
    "jug",
    "cup",
    often(3, 1.5),
  ),
  skate,
  rinkside,
  decorateDoor,
  firewood,
  neighbours,
  stableCare,
  buildSnowman,
  snowballFight,
  snowAngels,
  meet("meet-north", [3.4, -22], [4.8, -22]),
  meet("meet-west", [-25, 4], [-25, 5.6]),
  meet("meet-south", [-3.4, 26.9], [-4.9, 26.9]),
];
