/**
 * FROSTBOUND cottage layout and decoration anchors (FB-06).
 *
 * Every player's cottage uses the same fixed, authored artwork. Players
 * personalise it only by putting an owned item into one of these
 * predefined anchors: there is no free positioning, dragging, building or
 * player-created geometry. Saved cottage state is `anchorId -> itemId`,
 * never coordinates.
 *
 * Coordinates are percentages (0–100) of each scene's reference box.
 * See docs/design/COTTAGE_ASSETS.md.
 */

export const DECORATION_CATEGORIES = [
  "ornament",
  "lighting",
  "cottage_trim",
  "tree_decor",
  "yard_decor",
] as const;
export type DecorationCategory = (typeof DECORATION_CATEGORIES)[number];

export type CottageSceneId = "exterior" | "interior";
export const COTTAGE_HOUSE_MODEL_ID = "porch-front-cottage" as const;
export type CottageHouseModelId = typeof COTTAGE_HOUSE_MODEL_ID;

export const COTTAGE_DECORATION_MODEL_IDS = [
  "evergreen-door-wreath",
  "roofline-string-light-run",
  "window-candle",
  "snowman",
  "wrapped-present-pile",
  "front-yard-fir-tree",
] as const;
export type CottageDecorationModelId =
  (typeof COTTAGE_DECORATION_MODEL_IDS)[number];

export interface CottageModelTransform {
  position: readonly [number, number, number];
  rotation: readonly [number, number, number];
  scale: number;
}

export type AnchorType =
  | "roof"
  | "roofline"
  | "window"
  | "door"
  | "porch"
  | "yard"
  | "mantel"
  | "indoor_tree";

export interface CottageAnchor {
  /** Stable ID; market items and saved cottage state refer to it. */
  id: string;
  label: string;
  scene: CottageSceneId;
  type: AnchorType;
  allowedCategories: readonly DecorationCategory[];
  /** Box (percent of the scene) the item sprite is fitted into. */
  box: { x: number; y: number; width: number; height: number };
  /** Sprites are scaled to fit the box and aligned to this point. */
  pivot: "bottom_center" | "center";
  /** Higher values draw on top of lower ones within a scene. */
  zIndex: number;
  /** Fixed local transform on the private Polyfork model, when supported. */
  modelTransform?: CottageModelTransform;
}

export interface CottageScene {
  id: CottageSceneId;
  label: string;
  asset: string;
}

export interface CottageManifest {
  cottageVersion: string;
  houseModelId: CottageHouseModelId;
  reference: { width: number; height: number; unit: "percent" };
  scaling: "contain";
  scenes: readonly CottageScene[];
  /** Smallest anchor side, in percent, so anchors stay tappable. */
  minAnchorSize: { width: number; height: number };
  /** One item per anchor. */
  exclusiveAnchors: true;
  anchors: readonly CottageAnchor[];
  /** Decoration sprite convention (see docs). */
  itemAssets: {
    prefix: "item_";
    viewBox: "0 0 128 128";
    maxBytes: number;
  };
}

export const COTTAGE_MANIFEST: CottageManifest = {
  cottageVersion: "v2",
  houseModelId: COTTAGE_HOUSE_MODEL_ID,
  reference: { width: 1200, height: 900, unit: "percent" },
  scaling: "contain",
  scenes: [
    { id: "exterior", label: "Outside", asset: "cottage-exterior-v1.svg" },
    { id: "interior", label: "Inside", asset: "cottage-interior-v1.svg" },
  ],
  minAnchorSize: { width: 6, height: 8 },
  exclusiveAnchors: true,
  anchors: [
    {
      id: "cottage_roof_peak",
      label: "Roof peak",
      scene: "exterior",
      type: "roof",
      allowedCategories: ["ornament", "lighting"],
      box: { x: 44, y: 8, width: 12, height: 13 },
      pivot: "bottom_center",
      zIndex: 2,
      modelTransform: {
        position: [0, 7.45, 0],
        rotation: [0, 0, 0],
        scale: 1,
      },
    },
    {
      id: "cottage_window_left",
      label: "Left window",
      scene: "exterior",
      type: "window",
      allowedCategories: ["ornament", "lighting"],
      box: { x: 29, y: 52, width: 12, height: 15 },
      pivot: "center",
      zIndex: 1,
      modelTransform: {
        position: [-3.98, 1.63, 1.5],
        rotation: [0, -Math.PI / 2, 0],
        scale: 1,
      },
    },
    {
      id: "cottage_window_right",
      label: "Right window",
      scene: "exterior",
      type: "window",
      allowedCategories: ["ornament", "lighting"],
      box: { x: 59, y: 52, width: 12, height: 15 },
      pivot: "center",
      zIndex: 1,
      modelTransform: {
        position: [3.98, 1.63, 1.5],
        rotation: [0, Math.PI / 2, 0],
        scale: 1,
      },
    },
    {
      id: "cottage_door_wreath",
      label: "Front door",
      scene: "exterior",
      type: "door",
      allowedCategories: ["cottage_trim", "ornament"],
      box: { x: 45, y: 61, width: 10, height: 12 },
      pivot: "center",
      zIndex: 2,
      modelTransform: {
        position: [-1.55, 0.95, 3.64],
        rotation: [0, 0, 0],
        scale: 0.55,
      },
    },
    {
      id: "cottage_porch_lantern",
      label: "Porch lantern",
      scene: "exterior",
      type: "porch",
      allowedCategories: ["lighting"],
      box: { x: 77, y: 56, width: 8, height: 16 },
      pivot: "bottom_center",
      zIndex: 2,
      modelTransform: {
        position: [2.4, 0, 5],
        rotation: [0, 0, 0],
        scale: 1,
      },
    },
    {
      id: "cottage_front_yard",
      label: "Front yard",
      scene: "exterior",
      type: "yard",
      allowedCategories: ["yard_decor", "lighting", "tree_decor"],
      box: { x: 6, y: 66, width: 16, height: 22 },
      pivot: "bottom_center",
      zIndex: 3,
      modelTransform: {
        position: [0, 0, 5.5],
        rotation: [0, 0, 0],
        scale: 1,
      },
    },
    {
      id: "cottage_front_eaves",
      label: "Front roofline",
      scene: "exterior",
      type: "roofline",
      allowedCategories: ["lighting"],
      box: { x: 16, y: 33, width: 68, height: 10 },
      pivot: "bottom_center",
      zIndex: 2,
      modelTransform: {
        position: [0, 0, 3.58],
        rotation: [0, 0, 0],
        scale: 1,
      },
    },
    {
      id: "cottage_hearth_mantel",
      label: "Fireplace mantel",
      scene: "interior",
      type: "mantel",
      allowedCategories: ["cottage_trim", "ornament", "tree_decor"],
      box: { x: 20, y: 22, width: 30, height: 15 },
      pivot: "bottom_center",
      zIndex: 2,
    },
    {
      id: "cottage_indoor_tree",
      label: "Corner tree",
      scene: "interior",
      type: "indoor_tree",
      allowedCategories: ["tree_decor", "ornament", "lighting"],
      box: { x: 64, y: 28, width: 24, height: 52 },
      pivot: "bottom_center",
      zIndex: 1,
    },
  ],
  itemAssets: { prefix: "item_", viewBox: "0 0 128 128", maxBytes: 8192 },
};

export function isDecorationCategory(
  value: string,
): value is DecorationCategory {
  return (DECORATION_CATEGORIES as readonly string[]).includes(value);
}

export function findCottageAnchor(
  id: string,
  manifest: CottageManifest = COTTAGE_MANIFEST,
): CottageAnchor | undefined {
  return manifest.anchors.find((anchor) => anchor.id === id);
}

/** True when an item of `category` may be placed in `anchorId`. */
export function canPlaceInAnchor(
  anchorId: string,
  category: string,
  manifest: CottageManifest = COTTAGE_MANIFEST,
): boolean {
  const anchor = findCottageAnchor(anchorId, manifest);
  return (
    !!anchor &&
    isDecorationCategory(category) &&
    anchor.allowedCategories.includes(category)
  );
}

/** Asset file name for a catalogue item's sprite, e.g. item_pine_wreath.svg. */
export function decorationAssetFile(assetId: string): string {
  return `${assetId}.svg`;
}

export function validateCottageManifest(manifest: CottageManifest): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const seen = new Set<string>();
  const scenes = new Set(manifest.scenes.map((scene) => scene.id));

  manifest.anchors.forEach((anchor, index) => {
    const { id, box } = anchor;
    if (!/^cottage_[a-z0-9_]+$/.test(id))
      errors.push(`Anchor ID must be snake_case starting with cottage_: ${id}`);
    if (seen.has(id)) errors.push(`Duplicate anchor ID: ${id}`);
    seen.add(id);
    if (!scenes.has(anchor.scene))
      errors.push(`Anchor ${id} uses unknown scene ${anchor.scene}`);
    if (anchor.allowedCategories.length === 0)
      errors.push(`Anchor ${id} must allow at least one category`);
    for (const category of anchor.allowedCategories)
      if (!isDecorationCategory(category))
        errors.push(`Anchor ${id} allows unknown category ${category}`);

    const inside =
      [box.x, box.y, box.width, box.height].every(Number.isFinite) &&
      box.x >= 0 &&
      box.y >= 0 &&
      box.width > 0 &&
      box.height > 0 &&
      box.x + box.width <= 100 &&
      box.y + box.height <= 100;
    if (!inside) errors.push(`Anchor ${id} box is outside the scene`);
    if (
      box.width < manifest.minAnchorSize.width ||
      box.height < manifest.minAnchorSize.height
    )
      errors.push(`Anchor ${id} is smaller than the minimum tap size`);

    manifest.anchors.slice(index + 1).forEach((other) => {
      const b = other.box;
      if (
        other.scene === anchor.scene &&
        box.x < b.x + b.width &&
        b.x < box.x + box.width &&
        box.y < b.y + b.height &&
        b.y < box.y + box.height
      )
        errors.push(`Anchors ${id} and ${other.id} overlap`);
    });
  });

  return { valid: errors.length === 0, errors };
}
