import type { VillageLocationId } from "./locations.js";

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

/** Polyfork-kit-only arrangements. Positions use the kit's metre scale. */
export const FOCUSED_ENVIRONMENT_COMPOSITIONS: Readonly<
  Record<VillageLocationId, FocusedEnvironmentComposition>
> = {
  "your-cottage": {
    frameRadius: 10,
    targetY: 3.1,
    placements: [
      terrain,
      fence(-4, -6),
      fence(4, -6),
      fence(-7, 0, 90),
      fence(7, 0, 90),
      fir(-7, 2.4, 1.35),
      fir(7, 2.4, 1.35),
      fir(-5, -3.2, 0.9),
      fir(5, -3.2, 0.9),
      {
        file: "village-christmas-tree.glb",
        position: [-9, 0, -7],
        scale: 0.55,
      },
      { file: "village-christmas-tree.glb", position: [9, 0, -7], scale: 0.55 },
      lamp(-5, 4.5),
      lamp(5, 4.5),
      path(5),
      path(9),
      path(13),
      {
        file: "candy-cane-path-markers.glb",
        position: [-1.1, 0.1, 8.3],
        rotation: [0, 90, 0],
      },
      {
        file: "candy-cane-path-markers.glb",
        position: [1.1, 0.1, 8.3],
        rotation: [0, -90, 0],
      },
      { file: "porch-rail-garland-run.glb", position: [0, 0, 3.7] },
      { file: "evergreen-door-wreath.glb", position: [0, 0.7, 3.92] },
      { file: "snowman.glb", position: [-5.5, 0, 5.5] },
      gift(5, 0.1, 0.8),
    ],
  },
  "candy-shop": {
    frameRadius: 9,
    targetY: 2.5,
    placements: [
      ...exteriorRing(),
      fir(-5, 3, 0.8),
      { file: "candy-cane-path-markers.glb", position: [0, 0.1, 5.2] },
      gift(-2.4, 1.5, 0.8),
      gift(2.3, 1.8, 0.7),
    ],
  },
  "ornament-shop": {
    frameRadius: 9,
    targetY: 2.5,
    placements: [
      ...exteriorRing(),
      fir(-5, 3, 0.8),
      { file: "giant-lawn-ornament-ball.glb", position: [-2.6, 0, 2.3] },
      gift(2.5, 1.5, 0.8),
    ],
  },
  "lights-shop": {
    frameRadius: 11,
    targetY: 3.1,
    placements: [
      ...exteriorRing(),
      fir(-5, 3, 0.8),
      {
        file: "light-up-wireframe-reindeer.glb",
        position: [3, 0, 2.6],
      },
      { file: "icicle-light-run.glb", position: [-2, 1.8, 3.85] },
    ],
  },
  "market-stall": {
    frameRadius: 9,
    targetY: 2.6,
    placements: [
      ...exteriorRing(),
      { file: "christmas-market-stall.glb", position: [-5, 0, -1.7] },
      { file: "christmas-market-stall.glb", position: [5, 0, -1.7] },
      fir(-6, 3, 0.85),
      fir(6, 3, 0.85),
      {
        file: "village-christmas-tree.glb",
        position: [-9, 0, -7],
        scale: 0.55,
      },
      {
        file: "village-christmas-tree.glb",
        position: [9, 0, -7],
        scale: 0.55,
      },
      gift(-2.5, 0.1, 0.8),
      gift(2.5, 0.1, 0.8),
      { file: "caroler.glb", position: [-3.8, 0, 3.2] },
      { file: "caroler.glb", position: [3.8, 0, 3.2] },
    ],
  },
  "tree-lot": {
    frameRadius: 8,
    targetY: 2.3,
    placements: [
      ...exteriorRing(),
      fir(-2.5, -1, 1.15),
      fir(2.8, -1, 1.15),
      { file: "cut-fir-in-a-bucket.glb", position: [-3, 0, 2.5] },
      { file: "netted-tree-bundle.glb", position: [3.1, 0, 2.4] },
      { file: "a-frame-cut-tree-rack.glb", position: [0, 0, -4] },
    ],
  },
  "ice-rink": {
    frameRadius: 7.5,
    targetY: 0.8,
    placements: [
      terrain,
      { file: "ice-rink-tile.glb", position: [-2, 0.05, 0] },
      {
        file: "ice-rink-tile.glb",
        position: [2, 0.05, 0],
        rotation: [0, 180, 0],
      },
      {
        file: "rink-board-run.glb",
        position: [-2, 0.05, 0],
        rotation: [0, 90, 0],
      },
      {
        file: "rink-board-run.glb",
        position: [2, 0.05, 0],
        rotation: [0, 180, 0],
      },
      { file: "rink-board-run.glb", position: [-2, 0.05, -2] },
      { file: "rink-board-run.glb", position: [2, 0.05, -2] },
      { file: "pair-of-ice-skates.glb", position: [-3.2, 0.12, 2.3] },
      fence(-6, -4),
      fence(6, -4),
      fir(-7, 1.5, 1.2),
      fir(7, 1.5, 1.2),
      lamp(-5.4, 3),
      lamp(5.4, 3),
      { file: "snowman.glb", position: [5, 0, -3] },
      { file: "candy-cane-path-markers.glb", position: [0, 0.1, 5] },
    ],
  },
  "reindeer-stable": {
    frameRadius: 12,
    targetY: 3,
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
