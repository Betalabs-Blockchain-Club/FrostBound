/**
 * Where the village's Christmas decorations go, and when each appears. Pure
 * and deterministic: the same village always gets the same decorations, drawn
 * only from the ground the scene leaves free. Nothing here touches three.js.
 */
import { seededRandom } from "../npc/population.js";
import type { Point, Road } from "../townPlan.js";
import { rankOf, type Quota } from "./progress.js";

/** An axis-aligned footprint, and how tall it stands. */
export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  top: number;
}

/** A wall-bearing building, turned as it stands: centre, half sizes, yaw. */
export interface Footprint {
  x: number;
  z: number;
  hx: number;
  hz: number;
  yaw: number;
  top: number;
}

export interface LayoutInput {
  roads: readonly Road[];
  /** Everything solid, small and large. */
  blocked: readonly Rect[];
  /** The ones with walls to hang things on. */
  buildings: readonly Footprint[];
  doors: readonly Point[];
  /** Ground the player can stand on, clear of every obstacle. */
  open: (x: number, z: number) => boolean;
  groundY: (x: number, z: number) => number;
  bridge: { center: Point; length: number; width: number };
  /** How far from the middle anything may stand. */
  limit: number;
  /** Places that deserve decoration first, most important first. */
  landmarks: readonly Point[];
}

/** What each category holds at the end of Dormant, Awakening, Festive, Grand. */
export const QUOTAS = {
  stations: [3, 9, 22, 40],
  facades: [3, 9, 22, 44],
  gifts: [5, 16, 38, 72],
  trees: [3, 8, 18, 34],
  candy: [1, 4, 10, 18],
  snowmen: [1, 3, 6, 11],
  arches: [0, 1, 3, 5],
  stalls: [0, 2, 5, 9],
  installs: [0, 0, 3, 8],
} as const satisfies Record<string, Quota>;

export interface Placed {
  x: number;
  y: number;
  z: number;
  rank: number;
}
export interface Bulb extends Placed {
  /** Which of the four twinkling colour groups. */
  group: number;
  size: number;
}
export interface Cable {
  from: [number, number, number];
  to: [number, number, number];
  rank: number;
}
export interface Gift extends Placed {
  yaw: number;
  w: number;
  h: number;
  d: number;
  colour: number;
  ribbon: number;
}
export interface Bauble extends Placed {
  size: number;
  colour: number;
}
export interface Facing extends Placed {
  yaw: number;
  scale: number;
}
export interface Post extends Placed {
  height: number;
}
export type ModelKind =
  | "tree"
  | "snowman"
  | "candy"
  | "arch"
  | "stall"
  | "ornament"
  | "reindeer"
  | "inflatable"
  | "gingerbread"
  | "bigPresent";
export interface ModelSpot extends Facing {
  kind: ModelKind;
  /** Height in metres; the renderer scales the model to it. */
  height: number;
}

/** A ground searchlight and the way its beam leans. */
export interface Searchlight {
  x: number;
  y: number;
  z: number;
  /** Compass heading of the lean, radians. */
  azimuth: number;
  /** Lean from the vertical, radians. */
  lean: number;
  /** Which stage first lights it: 3 for the first four, then up to 4. */
  rank: number;
  hue: number;
}

export interface Layout {
  searchlights: Searchlight[];
  bulbs: Bulb[];
  cables: Cable[];
  gifts: Gift[];
  baubles: Bauble[];
  wreaths: Facing[];
  swags: Facing[];
  posts: Post[];
  bells: Placed[];
  stars: Placed[];
  models: ModelSpot[];
  motifs: Record<keyof typeof QUOTAS, number>;
}

const TAU = Math.PI * 2;

/** Distance from a point to a segment, and the nearest point on it. */
function nearest(p: Point, a: Point, b: Point): { d: number; at: Point } {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dz * dz || 1;
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2),
  );
  const at: Point = [a[0] + dx * t, a[1] + dz * t];
  return { d: Math.hypot(p[0] - at[0], p[1] - at[1]), at };
}

export function buildLayout(input: LayoutInput): Layout {
  const random = seededRandom(0xc4157);
  const out: Layout = {
    searchlights: [],
    bulbs: [],
    cables: [],
    gifts: [],
    baubles: [],
    wreaths: [],
    swags: [],
    posts: [],
    bells: [],
    stars: [],
    models: [],
    motifs: {
      stations: 0,
      facades: 0,
      gifts: 0,
      trees: 0,
      candy: 0,
      snowmen: 0,
      arches: 0,
      stalls: 0,
      installs: 0,
    },
  };
  const segments = input.roads.flatMap(({ points, width }) =>
    points.slice(1).map((b, i) => ({ a: points[i]!, b, width })),
  );
  /** Metres from the edge of the nearest road, and the way towards it. */
  const roadEdge = (p: Point) => {
    let best = { d: Infinity, at: [0, 0] as Point, width: 4 };
    for (const s of segments) {
      const hit = nearest(p, s.a, s.b);
      const d = hit.d - s.width / 2;
      if (d < best.d) best = { d, at: hit.at, width: s.width };
    }
    return best;
  };
  const doorGap = (p: Point) =>
    Math.min(...input.doors.map((d) => Math.hypot(p[0] - d[0], p[1] - d[1])));
  const inside = (x: number, z: number, margin: number) =>
    input.blocked.some(
      (r) =>
        x > r.x0 - margin &&
        x < r.x1 + margin &&
        z > r.z0 - margin &&
        z < r.z1 + margin,
    );
  /** Clear of both ends of the bridge, where the path narrows to its deck. */
  const bridgeGap = (x: number, z: number) =>
    Math.hypot(x - input.bridge.center[0], z - input.bridge.center[1]) -
    input.bridge.length / 2;
  /** The square keeps its own standing places; the crowd's strips are left. */
  const inSquare = (x: number, z: number) => Math.hypot(x, z) < 13;
  /** Free ground for something standing `r` wide, clear of paths and people. */
  const free = (x: number, z: number, r: number, edge = 2.7) =>
    Math.hypot(x, z) < input.limit &&
    !inSquare(x, z) &&
    input.open(x, z) &&
    !inside(x, z, r) &&
    roadEdge([x, z]).d >= edge &&
    doorGap([x, z]) > 3.6 &&
    bridgeGap(x, z) > 6;

  /** Spread a category out: each new motif as far as can be from the last. */
  const order = <T extends { x: number; z: number }>(
    pool: T[],
    quota: Quota,
    first: readonly Point[] = [],
  ): { item: T; rank: number }[] => {
    const total = quota[3];
    const chosen: T[] = [];
    const left = [...pool];
    // Landmarks first, whichever of them has room.
    for (const l of first) {
      if (chosen.length >= total) break;
      let best = -1;
      let gap = Infinity;
      left.forEach((c, i) => {
        const d = Math.hypot(c.x - l[0], c.z - l[1]);
        if (d < gap) [best, gap] = [i, d];
      });
      if (best >= 0 && gap < 14) chosen.push(left.splice(best, 1)[0]!);
    }
    while (chosen.length < total && left.length) {
      let best = 0;
      let far = -1;
      left.forEach((c, i) => {
        let near = Infinity;
        for (const o of chosen)
          near = Math.min(near, (c.x - o.x) ** 2 + (c.z - o.z) ** 2);
        if (!chosen.length) near = c.x * c.x + c.z * c.z;
        if (near > far) [best, far] = [i, near];
      });
      chosen.push(left.splice(best, 1)[0]!);
    }
    return chosen.map((item, i) => ({ item, rank: rankOf(i, quota) }));
  };

  /* -------------------------------------------------------- open ground */
  const ground: { x: number; z: number }[] = [];
  for (let x = -input.limit; x <= input.limit; x += 1.5)
    for (let z = -input.limit; z <= input.limit; z += 1.5) {
      const [jx, jz] = [x + (random() - 0.5) * 0.8, z + (random() - 0.5) * 0.8];
      if (free(jx, jz, 1, 3)) ground.push({ x: jx, z: jz });
    }

  /* --------------------------------------------------------- string lights */
  const bulbsAlong = (
    a: [number, number, number],
    b: [number, number, number],
    sag: number,
    rank: number,
    every = 0.7,
  ) => {
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const n = Math.max(2, Math.round(length / every));
    let last: [number, number, number] = a;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const p: [number, number, number] = [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag,
        a[2] + (b[2] - a[2]) * t,
      ];
      out.cables.push({ from: last, to: p, rank });
      if (i < n)
        out.bulbs.push({
          x: p[0],
          y: p[1] - 0.06,
          z: p[2],
          rank,
          group: (i + Math.round(a[0] + a[2])) & 3,
          size: 0.9 + random() * 0.3,
        });
      last = p;
    }
  };

  /* ----------------------------------------- lantern posts along the streets */
  interface Station {
    x: number;
    z: number;
    a: [number, number];
    b: [number, number];
    along: [number, number];
    prev: number;
  }
  const stations: Station[] = [];
  for (const { points, width } of input.roads) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      const kerb = width / 2 + 0.45;
      let previous = -1;
      for (let s = 3.5; s < length - 3; s += 7) {
        const [cx, cz] = [a[0] + ux * s, a[1] + uz * s];
        const left: [number, number] = [cx - uz * kerb, cz + ux * kerb];
        const right: [number, number] = [cx + uz * kerb, cz - ux * kerb];
        const ok = (p: [number, number]) =>
          input.open(p[0], p[1]) &&
          !inside(p[0], p[1], 0.3) &&
          doorGap(p) > 2.4 &&
          Math.hypot(p[0], p[1]) > 12.8 &&
          Math.hypot(p[0], p[1]) < input.limit;
        if (!ok(left) || !ok(right)) {
          previous = -1;
          continue;
        }
        // Not twice at the crossing of two streets.
        if (stations.some((t) => Math.hypot(t.x - cx, t.z - cz) < 4)) {
          previous = -1;
          continue;
        }
        stations.push({
          x: cx,
          z: cz,
          a: left,
          b: right,
          along: [ux, uz],
          prev: previous,
        });
        previous = stations.length - 1;
      }
    }
  }
  const ordered = order(stations, QUOTAS.stations, input.landmarks);
  out.motifs.stations = ordered.length;
  const rankOfStation = new Map(ordered.map(({ item, rank }) => [item, rank]));
  for (const { item: s, rank } of ordered) {
    for (const end of [s.a, s.b])
      out.posts.push({
        x: end[0],
        y: input.groundY(end[0], end[1]),
        z: end[1],
        rank,
        height: 4,
      });
    const gy = input.groundY(s.x, s.z);
    // Across the street, and along each side to the post before it.
    bulbsAlong(
      [s.a[0], gy + 3.7, s.a[1]],
      [s.b[0], gy + 3.7, s.b[1]],
      0.55,
      rank,
    );
    out.bells.push({ x: s.x, y: gy + 3.15, z: s.z, rank });
    const before = s.prev >= 0 ? stations[s.prev] : undefined;
    if (before) {
      // Joined at whichever rank comes later, so a strand never dangles.
      const joined = Math.max(rank, rankOfStation.get(before) ?? Infinity);
      if (joined < Infinity)
        for (const [p, q] of [
          [before.a, s.a],
          [before.b, s.b],
        ] as const)
          bulbsAlong(
            [p[0], gy + 3.7, p[1]],
            [q[0], gy + 3.7, q[1]],
            0.5,
            joined,
            0.8,
          );
    }
  }

  /* ----------------------------------------------- building fronts and roofs */
  interface Face {
    x: number;
    z: number;
    yaw: number;
    width: number;
    top: number;
    nx: number;
    nz: number;
  }
  const faces: Face[] = [];
  for (const b of input.buildings) {
    // The walls' own axes: local x and local z, turned by the building's yaw.
    const [cs, sn] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const sides = [
      { nx: sn, nz: cs, half: b.hz, width: b.hx * 2 },
      { nx: -sn, nz: -cs, half: b.hz, width: b.hx * 2 },
      { nx: cs, nz: -sn, half: b.hx, width: b.hz * 2 },
      { nx: -cs, nz: sn, half: b.hx, width: b.hz * 2 },
    ].map((side) => ({
      ...side,
      x: b.x + side.nx * side.half,
      z: b.z + side.nz * side.half,
    }));
    for (const s of sides) {
      if (s.width < 3) continue;
      const out3: Point = [s.x + s.nx * 2.2, s.z + s.nz * 2.2];
      // Fronts that look onto a street, a path or a door; not the backs.
      const near = roadEdge(out3).d < 6 || doorGap(out3) < 6;
      if (!near || inside(out3[0], out3[1], 0) || Math.hypot(...out3) < 12)
        continue;
      faces.push({
        x: s.x,
        z: s.z,
        yaw: Math.atan2(s.nx, s.nz),
        width: s.width,
        top: b.top,
        nx: s.nx,
        nz: s.nz,
      });
    }
  }
  const dressed = order(faces, QUOTAS.facades, input.landmarks);
  out.motifs.facades = dressed.length;
  for (const { item: f, rank } of dressed) {
    const [tx, tz] = [-f.nz, f.nx];
    const off = 0.14;
    const base = input.groundY(f.x, f.z);
    // Below the roof, which is much of a building's height: the walls end
    // well under the ridge.
    const eave = Math.max(3.1, Math.min(4.2, f.top * 0.6));
    const half = f.width / 2 - 0.35;
    // The roofline: a strand of lights along the whole front.
    bulbsAlong(
      [f.x - tx * half + f.nx * off, base + eave, f.z - tz * half + f.nz * off],
      [f.x + tx * half + f.nx * off, base + eave, f.z + tz * half + f.nz * off],
      0.28,
      rank,
      0.55,
    );
    // A wreath and bow in each bay, and a garland swung between them.
    const bays = Math.max(1, Math.floor(f.width / 2.8));
    for (let i = 0; i < bays; i++) {
      const u = (i + 0.5) / bays - 0.5;
      let [px, pz] = [
        f.x + tx * u * f.width * 0.7,
        f.z + tz * u * f.width * 0.7,
      ];
      // Never over an entrance: slide along the wall to the first clear bay.
      for (const slide of [1.5, -1.5, 2.6, -2.6]) {
        if (doorGap([px + f.nx * 1.2, pz + f.nz * 1.2]) >= 2.6) break;
        [px, pz] = [
          f.x + tx * (u * f.width * 0.7 + slide),
          f.z + tz * (u * f.width * 0.7 + slide),
        ];
      }
      const high = f.top > 7 && eave > 3.6 && i % 2 === 0;
      out.wreaths.push({
        x: px + f.nx * off,
        y: base + (high ? eave - 0.6 : Math.min(2.4, eave - 0.7)),
        z: pz + f.nz * off,
        yaw: f.yaw,
        scale: Math.min(1.7 + random() * 0.5, (f.width * 0.7) / bays / 1.2),
        rank,
      });
      if (i < bays - 1)
        out.swags.push({
          x: px + (tx * f.width * 0.7) / bays / 2 + f.nx * off,
          y: base + Math.min(3.5, eave - 0.3),
          z: pz + (tz * f.width * 0.7) / bays / 2 + f.nz * off,
          yaw: f.yaw,
          scale: (f.width * 0.7) / bays,
          rank,
        });
    }
  }

  /* ------------------------------------------------------------ gifts */
  interface Spot {
    x: number;
    z: number;
  }
  const flanks: Spot[] = [];
  for (const door of input.doors) {
    // To either side of the path to a door, and a little in front of the wall.
    // The building this door belongs to: the nearest wall within reach.
    const wall = input.buildings
      .map((b) => ({
        b,
        d: Math.hypot(door[0] - b.x, door[1] - b.z) - Math.max(b.hx, b.hz),
      }))
      .filter(({ d }) => d < 4)
      .sort((p, q) => p.d - q.d)[0]?.b;
    if (!wall) continue;
    const [cx, cz] = [wall.x, wall.z];
    const [dx, dz] = [door[0] - cx, door[1] - cz];
    const len = Math.hypot(dx, dz) || 1;
    const [nx, nz] = [dx / len, dz / len];
    for (const side of [-1, 1]) {
      const p: Spot = {
        x: door[0] - nz * side * 4.2 - nx * 0.4,
        z: door[1] + nx * side * 4.2 - nz * 0.4,
      };
      if (free(p.x, p.z, 0.7, 0.9)) flanks.push(p);
    }
  }
  const giftPool = [...flanks, ...ground.filter((_, i) => i % 3 === 0)];
  const wrapped = order(giftPool, QUOTAS.gifts, input.landmarks);
  out.motifs.gifts = wrapped.length;
  for (const { item: spot, rank } of wrapped) {
    const n = 3 + Math.floor(random() * 4);
    const yaw = random() * TAU;
    for (let i = 0; i < n; i++) {
      const big = i === 0 ? 1 : 0.5 + random() * 0.5;
      const w = (0.4 + big * 0.5) * 1.5;
      const ring = i === 0 ? 0 : (0.5 + random() * 0.3) * 2.1;
      const a = yaw + (i / n) * TAU;
      // Heaped: the first box low and wide, the rest around it, some on top.
      const stacked = i > 2 ? (0.5 + big * 0.1) * 1.5 : 0;
      // A heap spreads wider than its centre's clearance: a box that would
      // land in a wall, or on the road, is left out.
      const gx = spot.x + Math.cos(a) * ring;
      const gz = spot.z + Math.sin(a) * ring;
      if (
        i > 0 &&
        (inside(gx, gz, w / 2) ||
          roadEdge([gx, gz]).d < 1.4 ||
          doorGap([gx, gz]) < 3 ||
          bridgeGap(gx, gz) < 4)
      )
        continue;
      out.gifts.push({
        x: spot.x + Math.cos(a) * ring,
        y: input.groundY(gx, gz) + stacked,
        z: spot.z + Math.sin(a) * ring,
        yaw: a + random(),
        w,
        h: w * (0.7 + random() * 0.4),
        d: w * (0.8 + random() * 0.3),
        colour: Math.floor(random() * 6),
        ribbon: Math.floor(random() * 4),
        rank,
      });
    }
  }

  /* ------------------------------------------------- trees and installations */
  const treeSpots = ground.filter((_, i) => i % 4 === 1);
  const trees = order(treeSpots, QUOTAS.trees, input.landmarks);
  out.motifs.trees = trees.length;
  trees.forEach(({ item: t, rank }, i) => {
    const size = [3.2, 4.6, 6.4][i % 3 === 2 ? 2 : i % 2]!;
    const y0 = input.groundY(t.x, t.z);
    out.models.push({
      kind: "tree",
      x: t.x,
      y: y0,
      z: t.z,
      yaw: random() * TAU,
      scale: 1,
      height: size,
      rank,
    });
    // Ornaments round the tree, and a spiral of lights.
    const baubles = Math.round(size * 3.5);
    for (let k = 0; k < baubles; k++) {
      const h = 0.18 + (k / baubles) * 0.66;
      const radius = (1 - h) * size * 0.3;
      const a = k * 2.4;
      out.baubles.push({
        x: t.x + Math.cos(a) * radius,
        y: y0 + h * size,
        z: t.z + Math.sin(a) * radius,
        size: 0.22 + random() * 0.14,
        colour: Math.floor(random() * 5),
        rank,
      });
    }
    const lights = Math.round(size * 4);
    for (let k = 0; k < lights; k++) {
      const h = 0.12 + (k / lights) * 0.78;
      const radius = (1 - h) * size * 0.31 + 0.05;
      const a = k * 1.7;
      out.bulbs.push({
        x: t.x + Math.cos(a) * radius,
        y: y0 + h * size,
        z: t.z + Math.sin(a) * radius,
        rank,
        group: k & 3,
        size: 0.8,
      });
    }
    out.stars.push({ x: t.x, y: y0 + size + 0.12, z: t.z, rank });
  });

  const spread = (
    kind: ModelKind,
    quota: Quota,
    pool: Spot[],
    height: number,
    key: keyof typeof QUOTAS,
    gap = 0,
  ) => {
    const chosen = order(pool, quota, input.landmarks);
    out.motifs[key] = chosen.length;
    for (const { item, rank } of chosen)
      out.models.push({
        kind,
        x: item.x,
        y: input.groundY(item.x, item.z),
        z: item.z,
        yaw: random() * TAU,
        scale: 1,
        height: height * (0.9 + random() * 0.25 + gap),
        rank,
      });
  };
  spread(
    "snowman",
    QUOTAS.snowmen,
    ground.filter((_, i) => i % 5 === 2),
    2.6,
    "snowmen",
  );

  // Installations, in the biggest clearings; a different one each time.
  const clearings = ground.filter((g) => free(g.x, g.z, 2.2, 3.4));
  const installs = order(clearings, QUOTAS.installs, input.landmarks);
  out.motifs.installs = installs.length;
  const kinds: [ModelKind, number][] = [
    ["ornament", 2.6],
    ["reindeer", 2.8],
    ["inflatable", 3],
    ["gingerbread", 2.4],
    ["bigPresent", 2.2],
  ];
  installs.forEach(({ item, rank }, i) => {
    const [kind, height] = kinds[i % kinds.length]!;
    out.models.push({
      kind,
      x: item.x,
      y: input.groundY(item.x, item.z),
      z: item.z,
      yaw: random() * TAU,
      scale: 1,
      height,
      rank,
    });
    // A ring of lights on the ground round each installation.
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU;
      out.bulbs.push({
        x: item.x + Math.cos(a) * 2.1,
        y: input.groundY(item.x, item.z) + 0.12,
        z: item.z + Math.sin(a) * 2.1,
        rank,
        group: k & 3,
        size: 1,
      });
    }
  });

  // Candy-cane runs along the kerb, and arches over the main streets.
  const kerb: (Spot & { yaw: number })[] = [];
  for (const { a, b, width } of segments) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    for (let s = 5; s < length - 4; s += 9)
      for (const side of [-1, 1]) {
        const off = width / 2 + 0.7;
        const x = a[0] + ux * s - uz * off * side;
        const z = a[1] + uz * s + ux * off * side;
        if (
          input.open(x, z) &&
          !inside(x, z, 0.4) &&
          doorGap([x, z]) > 2.6 &&
          Math.hypot(x, z) > 13.5
        )
          kerb.push({ x, z, yaw: Math.atan2(ux, uz) + Math.PI / 2 });
      }
  }
  const canes = order(kerb, QUOTAS.candy, input.landmarks);
  out.motifs.candy = canes.length;
  for (const { item, rank } of canes)
    out.models.push({
      kind: "candy",
      x: item.x,
      y: input.groundY(item.x, item.z),
      z: item.z,
      yaw: item.yaw,
      scale: 1,
      height: 1.8,
      rank,
    });
  const mouths = stations.filter(
    (s) =>
      Math.hypot(s.x, s.z) > 15 &&
      input.roads.some(({ width }) => width >= 4.5) &&
      roadEdge([s.x, s.z]).width >= 4.5,
  );
  const gates = order(mouths, QUOTAS.arches, input.landmarks);
  out.motifs.arches = gates.length;
  for (const { item: s, rank } of gates)
    out.models.push({
      kind: "arch",
      x: s.x,
      y: input.groundY(s.x, s.z),
      z: s.z,
      yaw: Math.atan2(s.along[0], s.along[1]),
      scale: 1,
      height: 4.6,
      rank,
    });

  // Market stalls with presents beside them, wherever the market has room.
  const market = ground.filter(
    (g) => g.x < -26 && g.x > -47 && g.z < -2 && g.z > -18,
  );
  const stalls = order(market, QUOTAS.stalls, [[-36, -6]]);
  out.motifs.stalls = stalls.length;
  for (const { item, rank } of stalls) {
    const road = roadEdge([item.x, item.z]);
    out.models.push({
      kind: "stall",
      x: item.x,
      y: input.groundY(item.x, item.z),
      z: item.z,
      yaw: Math.atan2(road.at[0] - item.x, road.at[1] - item.z),
      scale: 1,
      height: 2.6,
      rank,
    });
    // Strung with lights, and a gift or two at the foot.
    bulbsAlong(
      [item.x - 1.4, input.groundY(item.x, item.z) + 2.7, item.z],
      [item.x + 1.4, input.groundY(item.x, item.z) + 2.7, item.z],
      0.2,
      rank,
      0.45,
    );
  }

  // The bridge: lights along both rails, and a lantern post at each end.
  const { center, length, width } = input.bridge;
  const gy = input.groundY(center[0], center[1]);
  const [bx0, bx1] = [center[0] - length / 2, center[0] + length / 2];
  for (const side of [-1, 1]) {
    const z = center[1] + (side * width) / 2;
    bulbsAlong([bx0, gy + 1.15, z], [bx1, gy + 1.15, z], 0.15, 2, 0.5);
    out.posts.push({ x: bx0 - 0.3, y: gy, z, rank: 2, height: 3.4 });
    out.posts.push({ x: bx1 + 0.3, y: gy, z, rank: 3, height: 3.4 });
  }
  bulbsAlong(
    [bx0, gy + 3.2, center[1]],
    [bx1, gy + 3.2, center[1]],
    0.6,
    3,
    0.6,
  );
  /* ----------------------------------------------------- searchlights */
  // Last, so nothing above is moved by them. Open ground well away from walls,
  // spread right round the village, each beam leaning where it meets no roof.
  const lampSites: { x: number; z: number }[] = [];
  for (let r = 27; r <= 47; r += 3)
    for (let a = 0; a < 72; a++) {
      const angle = (a / 72) * TAU + r * 0.37;
      const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
      const nearWall = input.buildings.some(
        (b) => Math.hypot(x - b.x, z - b.z) < Math.max(b.hx, b.hz) + 6.5,
      );
      if (
        free(x, z, 1.5, 3.6) &&
        !nearWall &&
        doorGap([x, z]) > 7 &&
        bridgeGap(x, z) > 10
      )
        lampSites.push({ x, z });
    }
  const lights = order(lampSites, [0, 0, 4, 8], []).map(({ item }) => item);
  const clearBeam = (x: number, z: number, azimuth: number, lean: number) => {
    for (let h = 2; h <= 16; h += 2) {
      const run = h * Math.tan(lean);
      const [px, pz] = [
        x + Math.cos(azimuth) * run,
        z + Math.sin(azimuth) * run,
      ];
      if (
        input.buildings.some(
          (b) =>
            b.top > h - 1 &&
            Math.hypot(px - b.x, pz - b.z) < Math.max(b.hx, b.hz) + 3,
        )
      )
        return false;
    }
    return true;
  };
  lights.forEach((site, i) => {
    const outward = Math.atan2(site.z, site.x);
    // Outwards is the first choice, then turning away from it.
    const choices = [0, 0.6, -0.6, 1.3, -1.3, 2.2, -2.2, Math.PI].map(
      (turn) => outward + turn,
    );
    const lean = 0.16 + (i % 2) * 0.1;
    const azimuth =
      choices.find((c) => clearBeam(site.x, site.z, c, lean)) ?? outward;
    out.searchlights.push({
      x: site.x,
      y: input.groundY(site.x, site.z),
      z: site.z,
      azimuth,
      lean,
      // The first four for Festive; the rest join as Grand Celebration nears.
      rank: i < 4 ? 3 : 3 + (i - 3) / 4,
      hue: i,
    });
  });

  return out;
}

/** What is standing at a progress: counts of each decoration. */
export function countAt(layout: Layout, progress: number) {
  const n = (list: readonly { rank: number }[]) =>
    list.reduce((sum, item) => sum + (item.rank <= progress ? 1 : 0), 0);
  return {
    bulbs: n(layout.bulbs),
    cables: n(layout.cables),
    gifts: n(layout.gifts),
    baubles: n(layout.baubles),
    wreaths: n(layout.wreaths),
    swags: n(layout.swags),
    posts: n(layout.posts),
    bells: n(layout.bells),
    stars: n(layout.stars),
    models: n(layout.models),
  };
}

export const instancesAt = (layout: Layout, progress: number) =>
  Object.entries(countAt(layout, progress))
    .filter(([key]) => key !== "cables")
    .reduce((sum, [, count]) => sum + count, 0);
