import { FOCUSED_ENVIRONMENT_COMPOSITIONS } from "./environmentCompositions.js";
import type { VillageLocationId } from "./locations.js";

/** Locations with their own focused 3D scene; the rest open a room. */
export type FocusedLocationId = Extract<
  VillageLocationId,
  keyof typeof FOCUSED_ENVIRONMENT_COMPOSITIONS
>;

export function isFocusedLocation(
  id: VillageLocationId,
): id is FocusedLocationId {
  return id in FOCUSED_ENVIRONMENT_COMPOSITIONS;
}

const KIT_ASSET_ROOT = `${import.meta.env.BASE_URL}assets/polyfork-opt/kit-christmas-village-fbc27a/`;

/** Individual models shipped in the canonical Polyfork Christmas Village kit. */
export const FOCUSED_ENVIRONMENT_ASSETS: Readonly<
  Record<FocusedLocationId, { file: string; label: string }>
> = {
  "neighbour-cottage": {
    file: "split-level-house.glb",
    label: "Split Level House",
  },
  "santas-sack": { file: "sack-of-toys.glb", label: "Santa's Sack" },
  "common-tree": {
    file: "village-christmas-tree.glb",
    label: "Village Christmas Tree",
  },
  "candy-shop": { file: "candy-shop.glb", label: "Candy Shop" },
  "ornament-shop": { file: "ornament-shop.glb", label: "Ornament Shop" },
  "lights-shop": {
    file: "christmas-lights-shop.glb",
    label: "Christmas Lights Shop",
  },
  "market-stall": {
    file: "christmas-market-stall.glb",
    label: "Christmas Market Stall",
  },
  "tree-lot": { file: "tree-lot-stand.glb", label: "Tree Lot Stand" },
  "ice-rink": { file: "ice-rink-tile.glb", label: "Ice Rink Tile" },
  "reindeer-stable": { file: "reindeer-stable.glb", label: "Reindeer Stable" },
  "post-office": {
    file: "letters-to-santa-mailbox.glb",
    label: "Letters to Santa Mailbox",
  },
  "hot-cocoa-stand": { file: "hot-cocoa-stand.glb", label: "Hot Cocoa Stand" },
  "your-cottage": {
    file: "porch-front-cottage.glb",
    label: "Porch Front Cottage",
  },
};

export function focusedEnvironmentUrl(locationId: FocusedLocationId): string {
  return polyforkAssetUrl(FOCUSED_ENVIRONMENT_ASSETS[locationId].file);
}

export function polyforkAssetUrl(filename: string): string {
  return `${KIT_ASSET_ROOT}${filename}`;
}

/** Every Polyfork file a focused location loads, for preloading and Retry. */
export function locationAssetUrls(locationId: FocusedLocationId): string[] {
  return [
    ...new Set([
      focusedEnvironmentUrl(locationId),
      ...FOCUSED_ENVIRONMENT_COMPOSITIONS[locationId].placements.map(
        ({ file }) => polyforkAssetUrl(file),
      ),
    ]),
  ];
}
