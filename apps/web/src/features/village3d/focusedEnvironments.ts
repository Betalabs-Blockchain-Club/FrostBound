import type { VillageLocationId } from "./locations.js";

const KIT_ASSET_ROOT = `${import.meta.env.BASE_URL}assets/polyfork/kit-christmas-village-fbc27a/`;

/** Individual models shipped in the canonical Polyfork Christmas Village kit. */
export const FOCUSED_ENVIRONMENT_ASSETS: Readonly<
  Record<VillageLocationId, { file: string; label: string }>
> = {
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

export function focusedEnvironmentUrl(locationId: VillageLocationId): string {
  return polyforkAssetUrl(FOCUSED_ENVIRONMENT_ASSETS[locationId].file);
}

export function polyforkAssetUrl(filename: string): string {
  return `${KIT_ASSET_ROOT}${filename}`;
}

export function locationForFeaturePath(path: string): VillageLocationId | null {
  switch (path) {
    case "/tree":
      return "common-tree";
    case "/market":
      return "candy-shop";
    case "/activities":
      return "ice-rink";
    case "/cottage":
      return "your-cottage";
    case "/post-office":
      return "post-office";
    case "/kitchen":
      return "hot-cocoa-stand";
    default:
      return null;
  }
}
