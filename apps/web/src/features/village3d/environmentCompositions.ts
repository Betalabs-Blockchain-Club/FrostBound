import type { VillageLocationId } from "./locations.js";

/** Village markers whose feature opens a dedicated room instead. */
type RoomLinkedLocationId =
  | "inventory-shelf"
  | "diary-post"
  | "village-well"
  | "trophy-stand"
  | "lookout-telescope"
  | "notice-board"
  | "dress-up-snowman"
  | "santas-workshop";

export interface EnvironmentPlacement {
  file: string;
  position: readonly [number, number, number];
  rotation?: readonly [number, number, number];
  scale?: number;
}

export interface FocusedEnvironmentComposition {
  frameRadius: number;
  targetY: number;
  mainScale?: number;
  /** Where the in-world button that opens the route's surface floats. */
  hotspot: readonly [number, number, number];
  placements: readonly EnvironmentPlacement[];
}

const terrain: EnvironmentPlacement = {
  file: "terrain.glb",
  position: [0.4, -0.35, 0],
  scale: 0.36,
};
const path = (z: number): EnvironmentPlacement => ({
  file: "front-walk-path-run.glb",
  position: [0, 0.05, z],
});
const fence = (
  x: number,
  z: number,
  rotation: number = 0,
): EnvironmentPlacement => ({
  file: "picket-fence-run.glb",
  position: [x, 0, z],
  rotation: [0, rotation, 0],
});
const fir = (x: number, z: number, scale = 1): EnvironmentPlacement => ({
  file: "front-yard-fir-tree.glb",
  position: [x, 0, z],
  scale,
});
const lamp = (x: number, z: number): EnvironmentPlacement => ({
  file: "garland-lamp-post.glb",
  position: [x, 0, z],
});
const gift = (x: number, z: number, scale = 1): EnvironmentPlacement => ({
  file: "big-wrapped-present.glb",
  position: [x, 0, z],
  scale,
});

const exteriorRing = (): EnvironmentPlacement[] => [
  terrain,
  fence(-4, -6),
  fence(4, -6),
  fence(-7, 0, 90),
  fence(7, 0, 90),
  fir(-7, 2.4, 1.2),
  fir(7, 2.4, 1.2),
  fir(-5, -3.2, 0.8),
  fir(5, -3.2, 0.8),
  { file: "village-christmas-tree.glb", position: [-9, 0, -7], scale: 0.48 },
  { file: "village-christmas-tree.glb", position: [9, 0, -7], scale: 0.48 },
  lamp(-5, 4),
  lamp(5, 4),
  path(5),
  path(9),
  path(13),
];

/** A shopfront on snow flat enough to set a counter out on. */
const shopfront = (
  ...extras: EnvironmentPlacement[]
): EnvironmentPlacement[] => [
  { ...terrain, position: [0, -0.05, 0], scale: 0.75 },
  ...exteriorRing().slice(1),
  ...extras,
];

/** Polyfork-kit-only arrangements. Positions use the kit's metre scale. */
export const FOCUSED_ENVIRONMENT_COMPOSITIONS: Readonly<
  Record<
    Exclude<VillageLocationId, RoomLinkedLocationId>,
    FocusedEnvironmentComposition
  >
> = {
  "neighbour-cottage": {
    frameRadius: 11,
    targetY: 2.8,
    hotspot: [0, 2.4, 4.6],
    placements: [
      ...exteriorRing(),
      { file: "curbside-mailbox.glb", position: [3.4, 0, 6] },
      { file: "snowman.glb", position: [-6, 0, 5.5] },
    ],
  },
  "santas-sack": {
    frameRadius: 4,
    targetY: 0.9,
    mainScale: 1.6,
    hotspot: [0, 2.1, 0.6],
    placements: [
      ...exteriorRing(),
      gift(-1.6, 0.6, 0.7),
      gift(1.7, 0.2, 0.55),
      { file: "wrapped-present-pile.glb", position: [1.4, 0, 1.6] },
    ],
  },
  "your-cottage": {
    frameRadius: 10,
    targetY: 3.1,
    hotspot: [0, 2.6, 4.4],
    placements: [
      // Only the house and its path: everything else is the owner's to add.
      terrain,
      fir(-9, -5, 1),
      fir(9, -5, 1),
      path(5),
      path(9),
      path(13),
    ],
  },
  "candy-shop": {
    frameRadius: 9,
    targetY: 2.5,
    hotspot: [0, 3.4, 2.4],
    placements: shopfront(
      { file: "candy-cane-path-markers.glb", position: [0, 0, 5.6] },
      { file: "gingerbread-house.glb", position: [4.2, 0, 3.4], scale: 3 },
      { file: "north-pole-treat-table.glb", position: [-4.6, 0, 2.6] },
      gift(4.6, 1.6, 0.8),
    ),
  },
  "ornament-shop": {
    frameRadius: 9,
    targetY: 2.5,
    hotspot: [0, 3.4, 2.4],
    placements: shopfront(
      {
        file: "village-christmas-tree.glb",
        position: [-4.8, 0, 1.8],
        scale: 0.42,
      },
      {
        file: "village-christmas-tree.glb",
        position: [4.8, 0, 1.8],
        scale: 0.34,
      },
      { file: "giant-lawn-ornament-ball.glb", position: [-4.2, 0, 4.4] },
      {
        file: "giant-lawn-ornament-ball.glb",
        position: [4.4, 0, 4.2],
        scale: 0.7,
      },
      { file: "hung-stocking-set.glb", position: [0, 0, -2.2] },
    ),
  },
  "lights-shop": {
    frameRadius: 11,
    targetY: 3.1,
    hotspot: [0, 4.2, 4.4],
    placements: shopfront(
      { file: "light-up-wireframe-reindeer.glb", position: [4, 0, 4.8] },
      {
        file: "light-up-wireframe-reindeer.glb",
        position: [4.9, 0, 4.2],
        rotation: [0, -40, 0],
      },
      { file: "icicle-light-run.glb", position: [-2, 1.8, 3.85] },
      { file: "icicle-light-run.glb", position: [2, 1.8, 3.85] },
      lamp(-4.4, 5),
      lamp(4.4, 6.2),
      { file: "front-yard-fir-tree.glb", position: [-5, 0, 3] },
    ),
  },
  "market-stall": {
    frameRadius: 9,
    targetY: 2.6,
    hotspot: [0, 3.4, 2.4],
    placements: shopfront(
      {
        file: "christmas-market-stall.glb",
        position: [-5.4, 0, -0.5],
        rotation: [0, 25, 0],
      },
      {
        file: "christmas-market-stall.glb",
        position: [5.4, 0, -0.5],
        rotation: [0, -25, 0],
      },
      { file: "north-pole-sign-post.glb", position: [-4.6, 0, 4] },
      { file: "toy-shelf.glb", position: [4.6, 0, 3.2], rotation: [0, -30, 0] },
      { file: "wrapped-present-pile.glb", position: [-3.9, 0, 2.8] },
      gift(3.6, 4.4, 0.8),
    ),
  },
  "tree-lot": {
    frameRadius: 9,
    targetY: 2.3,
    hotspot: [0, 3.2, 1.8],
    placements: shopfront(
      { file: "a-frame-cut-tree-rack.glb", position: [0, 0, -3.4] },
      { file: "netted-tree-bundle.glb", position: [4.8, 0, 3.6] },
      { file: "tree-netting-baler.glb", position: [5.2, 0, 0.6] },
      fence(-5.6, 1, 90),
      fence(5.6, 1, 90),
      lamp(-4.8, 4.6),
      lamp(4.8, 4.6),
      fir(-3, -1.4, 1.15),
      fir(3, -1.4, 1.15),
      { file: "roofline-string-light-run.glb", position: [-2, 3.3, 1.2] },
      { file: "roofline-string-light-run.glb", position: [2, 3.3, 1.2] },
    ),
  },
  "ice-rink": {
    frameRadius: 12,
    targetY: 0.8,
    hotspot: [0, 1.6, 0.6],
    placements: [
      // Larger snow ground, so its level middle holds the whole rink.
      { ...terrain, position: [0, -0.35, 0], scale: 1 },
      // A 16 by 12 metre rink, with room to skate wide figure eights.
      ...[-6, -2, 2, 6].flatMap((x) =>
        [-4, 0, 4].map((z) => ({
          file: "ice-rink-tile.glb",
          position: [x, 0.05, z] as const,
        })),
      ),
      ...[-6, -2, 2, 6].flatMap((x) => [
        { file: "rink-board-run.glb", position: [x, 0.05, -6] as const },
        { file: "rink-board-run.glb", position: [x, 0.05, 6] as const },
      ]),
      ...[-4, 0, 4].flatMap((z) =>
        [-8, 8].map((x) => ({
          file: "rink-board-run.glb",
          position: [x, 0.05, z] as const,
          rotation: [0, 90, 0] as const,
        })),
      ),
      { file: "pair-of-ice-skates.glb", position: [-7, 0.12, 6.8] },
      fence(-10, -7),
      fence(10, -7),
      fir(-10.5, 1.5, 1.2),
      fir(10.5, 1.5, 1.2),
      lamp(-9, 6.5),
      lamp(9, 6.5),
      { file: "snowman.glb", position: [9.5, 0, -4] },
      { file: "candy-cane-path-markers.glb", position: [0, 0.1, 8] },
    ],
  },
  "reindeer-stable": {
    frameRadius: 12,
    targetY: 3,
    hotspot: [0, 3.0, 4.4],
    placements: [
      ...exteriorRing(),
      { file: "reindeer.glb", position: [4.4, 0, 3.1] },
      { file: "reindeer.glb", position: [-4.2, 0, 3.4] },
      fence(-7, 0),
      fence(7, 0),
      { file: "snowball-pile.glb", position: [4, 0, -4] },
    ],
  },
  "post-office": {
    frameRadius: 6.5,
    targetY: 1.3,
    hotspot: [0, 2.9, 0.6],
    mainScale: 1.8,
    placements: [
      terrain,
      path(2.5),
      {
        file: "candy-cane-arch.glb",
        position: [0, 0, -4.5],
        scale: 0.65,
      },
      fir(-3.8, -1.8, 0.8),
      fir(3.7, -1.6, 0.8),
      lamp(-3.2, 1.4),
      lamp(3.2, 1.4),
      fence(-4.5, -4),
      fence(4.5, -4),
      { file: "snowman.glb", position: [2.2, 0, -2] },
    ],
  },
  "hot-cocoa-stand": {
    frameRadius: 8.5,
    targetY: 2.7,
    hotspot: [0, 2.6, 2.4],
    placements: [
      ...exteriorRing(),
      fir(-5, 3, 0.9),
      { file: "snowman.glb", position: [3.5, 0, 3] },
      { file: "north-pole-treat-table.glb", position: [-3, 0, 2.8] },
      gift(2.3, 2.2, 0.7),
    ],
  },
  "common-tree": {
    frameRadius: 10,
    targetY: 4.5,
    hotspot: [0, 4.5, 2.9],
    placements: [
      terrain,
      path(5),
      fence(-6, -4),
      fence(6, -4),
      fir(-7, 2, 1.2),
      fir(7, 2, 1.2),
      lamp(-5, -1),
      lamp(5, -1),
      { file: "wrapped-present-pile.glb", position: [0, 0, 3.5] },
      { file: "snowman.glb", position: [-4, 0, 3] },
      gift(3.2, 2.5, 0.8),
    ],
  },
};
