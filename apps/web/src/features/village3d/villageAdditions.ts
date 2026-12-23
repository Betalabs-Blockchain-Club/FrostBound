import { polyforkAssetUrl } from "./focusedEnvironments.js";
import { ROOM_ASSETS } from "./roomCompositions.js";

/**
 * Approved props placed on top of the original village, for features the
 * authored scene has no object for. `scene.glb` itself is never edited;
 * positions are town coordinates, see `townPlan.ts`.
 */
export const VILLAGE_ADDITIONS = {
  "added-porch-cottage": {
    url: polyforkAssetUrl("porch-front-cottage.glb"),
    position: [12, 31],
    scale: 0.75,
  },
  "added-neighbour-house": {
    url: polyforkAssetUrl("split-level-house.glb"),
    position: [22, 31],
    scale: 0.6,
  },
  "added-diary-post": {
    url: polyforkAssetUrl("little-free-library-post.glb"),
    position: [5, -19],
    scale: 1,
  },
  "added-notice-board": {
    url: ROOM_ASSETS.noticeBoard,
    position: [11, -18],
    scale: 0.9,
  },
  "added-wishing-well": {
    url: ROOM_ASSETS.well,
    position: [20, -9],
    scale: 1.5,
  },
  "added-trophy": {
    url: ROOM_ASSETS.trophy,
    position: [23, -15],
    scale: 5,
  },
  "added-telescope": {
    url: ROOM_ASSETS.telescope,
    position: [28, -31],
    scale: 1.8,
  },
} as const satisfies Record<
  string,
  { url: string; position: readonly [number, number]; scale: number }
>;

export type VillageAdditionName = keyof typeof VILLAGE_ADDITIONS;

/** The addition models in the order the village asks for them. */
export const ADDITION_URLS = Object.values(VILLAGE_ADDITIONS).map(
  ({ url }) => url,
);
