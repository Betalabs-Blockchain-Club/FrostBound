/**
 * The town layout, as data. The authored `scene.glb` is never edited: its
 * objects are moved at load time, in groups that keep their own arrangement.
 */

export type Point = readonly [number, number];

/** Snow disc radius, and how far from the middle the player may walk. */
export const GROUND_RADIUS = 74;
export const WALK_LIMIT = 48;
export const PLAZA_RADIUS = 12;

const FOREST_INNER = 60;
const FOREST_DEPTH = 10;

export interface Road {
  points: readonly Point[];
  width: number;
}

const main = (...points: Point[]): Road => ({ points, width: 4.5 });
const lane = (...points: Point[]): Road => ({ points, width: 3.5 });

export const ROADS: readonly Road[] = [
  // Ring street around the centre.
  main([-28, -25], [28, -25], [28, 24], [-28, 24], [-28, -25]),
  // Avenues from the square.
  main([0, -10], [0, -25]),
  main([0, 10], [0, 24]),
  main([-10, 0], [-28, 0]),
  main([10, 0], [28, 0]),
  lane([7, -7], [28, -25]),
  lane([7, 7], [28, 24]),
  // Market row, recreation loop, tree lot, cottage lane and lookout.
  main([-28, -12], [-46, -12], [-46, 0], [-28, 0]),
  lane([-28, 17], [-44, 17], [-44, 28], [-20, 28], [-20, 24]),
  lane([28, -13], [46, -13], [46, 14], [28, 14]),
  main([6, 24], [6, 38], [47, 38], [47, 24], [28, 24]),
  lane([6, 38], [-10, 38], [-10, 24]),
  lane([28, -25], [38, -35], [18, -36], [18, -25]),
];

/** A frozen brook between the play field and the cottages. */
export const BROOK: Road = {
  points: [
    [-4, 66],
    [-2, 52],
    [-4, 42],
    [-4, 34],
    [-4, 30],
  ],
  width: 3,
};
export const POND = { center: [-4, 29.5] as Point, radius: 2.4 };
/** Where a road crosses the brook. */
export const BRIDGE = { center: [-4, 38] as Point, length: 6, width: 3.5 };

type Placement = Point | "forest" | "hidden";

interface Cluster {
  match: (name: string, x: number, z: number) => boolean;
  offset: Point;
}

const within =
  (x0: number, x1: number, z0: number, z1: number) =>
  (_name: string, x: number, z: number) =>
    x >= x0 && x <= x1 && z >= z0 && z <= z1;
const named =
  (...names: string[]) =>
  (name: string) =>
    names.includes(name);
const both =
  (a: Cluster["match"], b: Cluster["match"]): Cluster["match"] =>
  (name, x, z) =>
    a(name, x, z) && b(name, x, z);

/** First match wins. Offsets move each group from its authored spot. */
const CLUSTERS: readonly Cluster[] = [
  // Market row
  { match: named("candy-shop"), offset: [-29, -11] },
  { match: named("ornament-shop"), offset: [-25.5, -11] },
  {
    match: named("christmas-lights-shop", "roofline-string-light-run"),
    offset: [-28, -11],
  },
  { match: named("christmas-market-stall"), offset: [-30.4, -15.8] },
  // Santa's quarter
  { match: within(-7.5, 5.5, -17, -4.2), offset: [0, -27] },
  {
    match: both(
      named(
        "santas-sleigh",
        "reindeer",
        "santa",
        "mrs-claus",
        "elf-present-carrier",
        "light-up-wireframe-reindeer",
        "wrapped-present-pile",
      ),
      within(-3, 7.5, -1, 6.5),
    ),
    offset: [-19, -35],
  },
  { match: named("letters-to-santa-mailbox"), offset: [17.6, -20] },
  {
    match: both(named("sack-of-toys"), within(4, 5, -1, 0)),
    offset: [5.6, -30.6],
  },
  // Reindeer paddock and recreation
  { match: within(-17.5, -6.8, 1.5, 10), offset: [-27, 4.5] },
  { match: within(-14, -5, 14.5, 20), offset: [-20.5, 15] },
  {
    match: named("puffy-coat-kid"),
    offset: [-20.2, 16],
  },
  { match: named("snowman"), offset: [-8.9, 15.6] },
  { match: named("christmas-yard-inflatable"), offset: [3.8, 27.1] },
  {
    match: both(
      named(
        "kids-snow-fort",
        "snowball-pile",
        "two-seat-toboggan",
        "wooden-runner-sled",
      ),
      within(3, 8.5, 15, 20),
    ),
    offset: [-22.5, 17],
  },
  // East side
  { match: named("hot-cocoa-stand"), offset: [19.25, 17.1] },
  {
    match: both(named("a-frame-cut-tree-rack"), within(5, 7, 10, 11)),
    offset: [34.1, -9.6],
  },
  // Gateway arch over the south avenue, its markers lining the verges
  {
    match: both(named("candy-cane-path-markers"), within(9, 11, 11, 12)),
    offset: [-12.7, 8.6],
  },
  {
    match: both(named("candy-cane-path-markers"), within(12, 13, 11, 12)),
    offset: [-9.3, 8.6],
  },
  {
    match: named("candy-cane-arch", "snowy-owl", "candy-cane-path-markers"),
    offset: [-11, 8.6],
  },
  { match: within(11.8, 17, -5, 14), offset: [22, -2] },
  // Town square
  { match: named("village-christmas-tree"), offset: [-0.6, -9] },
  { match: within(-1.5, 4, 10, 12.5), offset: [-0.6, -9] },
  { match: within(-3, -2, 10, 12.5), offset: [-3, -6.6] },
  { match: within(0, 3, 15, 16), offset: [0.8, -10.4] },
  { match: within(-9, -8, 12, 13), offset: [-3.9, -19.2] },
  { match: within(-2.5, -1.5, 15, 15.5), offset: [14.5, -21.2] },
  { match: named("ploughed-snowbank-run", "snow-shovel"), offset: [-8, -4] },
];

/** Replaced by cloned street furniture, or by the new ground and roads. */
const REPLACED = new Set([
  "christmas-village-terrain",
  "north-pole-lane-tile",
  "garland-lamp-post",
  "north-pole-sign-post",
]);

/** Where an authored object goes; `undefined` means no rule covers it. */
export function placeAuthored(
  name: string,
  x: number,
  z: number,
): Placement | undefined {
  if (REPLACED.has(name)) return "hidden";
  if (name === "front-yard-fir-tree") return "forest";
  const cluster = CLUSTERS.find(({ match }) => match(name, x, z));
  return cluster && [x + cluster.offset[0], z + cluster.offset[1]];
}

/** Pushes the authored tree line out to frame the town. */
export function placeFir(x: number, z: number): Point {
  const depth = Math.min(1, Math.max(0, (Math.hypot(x, z) - 14) / 13));
  const radius = FOREST_INNER + depth * FOREST_DEPTH;
  const angle = Math.atan2(z, x);
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

export interface Prop {
  /** An object in the authored scene, or a separately loaded model. */
  model: string;
  position: Point;
  rotation?: number;
  scale?: number;
}

const props = (model: string, positions: readonly Point[], scale = 1): Prop[] =>
  positions.map((position) => ({ model, position, scale }));

/** Benches look towards the middle of the square. */
const facingCentre = (positions: readonly Point[]): Prop[] =>
  positions.map((position) => ({
    model: "bench",
    position,
    rotation: Math.atan2(-position[0], -position[1]),
  }));

export const PROPS: readonly Prop[] = [
  ...props("garland-lamp-post", [
    [-9, -9],
    [12.5, -3.4],
    [-9, 9],
    [12.5, 3.4],
    [-3.2, -16],
    [3.2, -21],
    [-4.8, 20.6],
    [3.2, 15],
    [-15, 3.2],
    [-22, -3.2],
    [15, -3.2],
    [22, 3.2],
    [-25, -21.5],
    [-12, -21.5],
    [25, -16],
    [25, 7],
    [25, 16.5],
    [-25, 20],
    [-25, 9],
    [-14, 21],
    [16, 21],
    [-43, -9],
    [18, 35.4],
    [37, 35],
    [31, -10],
    [-41, 25],
  ]),
  ...props("north-pole-sign-post", [
    [3.8, -28],
    [-31.2, 3.4],
    [31.2, 3.4],
    [2.8, 27.2],
    [-31, -22],
    [31.5, -22],
  ]),
  ...props("candy-cane-path-markers", [
    [-2.9, -13],
    [2.9, -13],
    [-2.9, 13],
    [2.9, 13],
  ]),
  ...facingCentre([
    [-4.2, -10.5],
    [4.2, -10.5],
    [-10.5, -4.2],
    [-10.5, 4.2],
    [10.5, -4.2],
    [10.5, 4.2],
    [-4.2, 10.5],
    [4.2, 10.5],
    [-16.5, 11],
    [-11.5, 11],
    [-14, 14],
  ]),
  ...facingCentre([
    [-24.8, -7],
    [24.8, -7],
    [-15, 26.8],
    [18, 26.8],
    [42, 17],
  ]),
  { model: "campfire", position: [-14, 11] },
  // Neighbouring homes along cottage lane.
  { model: "cabin", position: [32, 31], scale: 0.8 },
  { model: "chalet", position: [41.5, 31], scale: 0.65 },
  // Little woods between neighbourhoods.
  ...props("spruce", [
    [-33, -31],
    [-38, -28],
    [-42, -34],
    [-33, -39],
    [-15, -41],
    [13, -43],
    [42, -23],
    [44, -29],
    [-37, 36],
    [-28, 42],
    [-20, 44],
    [36, 45],
    [13, 45],
    [-22, 8],
    [-20, 13],
    [20, 7],
    [22, 11],
  ]),
  ...props(
    "spruce",
    [
      [-23, 11],
      [23, 8],
      [-18, -7],
      [19, -4.6],
    ],
    0.7,
  ),
];
