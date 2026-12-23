import type { Box3 } from "three";
import { BRIDGE, ROADS, WALK_LIMIT, type Point } from "../townPlan.js";
import type { Footprint, LayoutInput, Rect } from "./layout.js";

/** Places that deserve their decorations first, most important first. */
export const LANDMARKS: readonly Point[] = [
  [32.5, 17], // the cocoa stand
  [-36, -6], // the market
  [0, -27], // the workshop and the sleigh
  [26, 34], // the cottages
  [-30, 32], // the rink
  [-40, 10], // the stable
  [34, -1], // the tree lot
  [-4, 38], // the bridge
];

const rect = (b: Box3): Rect => ({
  x0: b.min.x,
  x1: b.max.x,
  z0: b.min.z,
  z1: b.max.z,
  top: b.max.y,
});

/** What the decoration layout needs, from what the scene measured. */
export function layoutInput(scene: {
  obstacles: readonly Box3[];
  /** Oriented footprints of the buildings; boxes stand in when absent. */
  footprints?: readonly Footprint[];
  doors: readonly Point[];
  open: (x: number, z: number) => boolean;
  groundY: (x: number, z: number) => number;
}): LayoutInput {
  const blocked = scene.obstacles.map(rect);
  // Real walls: wide, deep and tall; not a lamp, a sign or a shrub.
  const walls = (
    scene.footprints ??
    blocked.map((r) => ({
      x: (r.x0 + r.x1) / 2,
      z: (r.z0 + r.z1) / 2,
      hx: (r.x1 - r.x0) / 2,
      hz: (r.z1 - r.z0) / 2,
      yaw: 0,
      top: r.top,
    }))
  ).filter((f) => f.top > 2.6 && f.hx >= 1.8 && f.hz >= 1.8);
  return {
    roads: ROADS,
    blocked,
    buildings: walls,
    doors: scene.doors,
    open: scene.open,
    groundY: scene.groundY,
    bridge: BRIDGE,
    limit: WALK_LIMIT,
    landmarks: LANDMARKS,
  };
}
