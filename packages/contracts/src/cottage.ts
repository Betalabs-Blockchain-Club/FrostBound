/**
 * FROSTBOUND cottage layout and decoration anchors (FB-06).
 *
 * Every player's cottage uses the same fixed, authored artwork. Players
 * personalise it only by putting an owned item into one of these
 * predefined anchors: there is no free positioning, dragging, building or
 * player-created geometry. Saved cottage state is `anchorId -> itemId`,
 * never coordinates.
 *
 * Positions are world coordinates in the 3D exterior and interior scenes.
 */

export const DECORATION_CATEGORIES = [
  "candy",
  "market_goods",
  "ornament",
  "lighting",
  "cottage_trim",
  "tree_decor",
  "yard_decor",
  "bench",
  "sign",
  "fence",
  "rug",
  "carpet",
  "wall_art",
  "clock",
  "shelf_decor",
  "sofa",
  "chair",
  "table",
  "coffee_table",
  "lamp",
  "ceiling_light",
  "bed",
  "bedding",
  "mirror",
  "wardrobe_accessory",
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
  "icicle-light-run",
  "light-up-wireframe-reindeer",
  "cut-fir-in-a-bucket",
  "columnar-evergreen-shrub",
  "village-christmas-tree",
] as const;
export type CottageDecorationModelId =
  (typeof COTTAGE_DECORATION_MODEL_IDS)[number];

export interface CottageModelTransform {
  position: readonly [number, number, number];
  rotation: readonly [number, number, number];
  scale: number;
}

export type CottageRoomId = "living" | "bedroom";

export interface CottageAnchor {
  /** Stable ID; market items and saved cottage state refer to it. */
  id: string;
  label: string;
  scene: CottageSceneId;
  /** Which interior room the slot is in. */
  room?: CottageRoomId;
  allowedCategories: readonly DecorationCategory[];
  /** Where the item stands in the 3D scene. */
  modelTransform: CottageModelTransform;
  /** Largest [width, height] an item may take here; it is scaled to fit. */
  fit: readonly [number, number];
}

export interface CottageScene {
  id: CottageSceneId;
  label: string;
  asset: string;
}

export interface CottageManifest {
  cottageVersion: string;
  houseModelId: CottageHouseModelId;
  scenes: readonly CottageScene[];
  /** One item per anchor. */
  exclusiveAnchors: true;
  anchors: readonly CottageAnchor[];
  /** Catalogue card sprite convention (see docs). */
  itemAssets: {
    prefix: "item_";
    viewBox: "0 0 128 128";
    maxBytes: number;
  };
}

function slot(
  id: string,
  label: string,
  scene: CottageSceneId,
  categories: string,
  position: [number, number, number],
  fit: [number, number],
  degrees = 0,
  room?: CottageRoomId,
  scale = 1,
): CottageAnchor {
  return {
    id,
    label,
    scene,
    ...(room ? { room } : {}),
    allowedCategories: categories.split(" ") as DecorationCategory[],
    modelTransform: {
      position,
      rotation: [0, (degrees * Math.PI) / 180, 0],
      scale,
    },
    fit,
  };
}

export const COTTAGE_MANIFEST: CottageManifest = {
  cottageVersion: "v3",
  houseModelId: COTTAGE_HOUSE_MODEL_ID,
  scenes: [
    { id: "exterior", label: "Outside", asset: "cottage-exterior-v1.svg" },
    { id: "interior", label: "Inside", asset: "cottage-interior-v1.svg" },
  ],
  exclusiveAnchors: true,
  anchors: [
    slot(
      "cottage_roof_peak",
      "Roof peak",
      "exterior",
      "ornament lighting",
      [0, 7.45, 0],
      [1.4, 1.4],
      0,
    ),
    slot(
      "cottage_window_left",
      "Left window",
      "exterior",
      "ornament lighting",
      [-3.98, 1.63, 1.5],
      [1, 1],
      -90,
    ),
    slot(
      "cottage_window_right",
      "Right window",
      "exterior",
      "ornament lighting",
      [3.98, 1.63, 1.5],
      [1, 1],
      90,
    ),
    slot(
      "cottage_door_wreath",
      "Front door",
      "exterior",
      "cottage_trim ornament",
      [-1.55, 0.95, 3.64],
      [0.8, 0.8],
      0,
      undefined,
      0.55,
    ),
    slot(
      "cottage_porch_lantern",
      "Porch lantern",
      "exterior",
      "lighting",
      [2.4, 0, 5],
      [0.8, 1.2],
      0,
    ),
    slot(
      "cottage_front_eaves",
      "Front roofline",
      "exterior",
      "lighting",
      [0, 0, 3.58],
      [6, 0.9],
      0,
    ),
    slot(
      "cottage_porch",
      "Porch",
      "exterior",
      "bench yard_decor candy market_goods",
      [-2.9, 0, 4.8],
      [1.7, 1.2],
      0,
    ),
    slot(
      "cottage_entrance",
      "Entrance",
      "exterior",
      "sign yard_decor lighting",
      [1.9, 0, 8],
      [1.2, 1.9],
      0,
    ),
    slot(
      "cottage_front_yard",
      "Front yard",
      "exterior",
      "yard_decor lighting tree_decor",
      [-4.6, 0, 7],
      [2.2, 2.4],
      0,
    ),
    slot(
      "cottage_garden",
      "Garden",
      "exterior",
      "yard_decor tree_decor bench",
      [4.8, 0, 6.6],
      [2.2, 2.6],
      0,
    ),
    slot(
      "cottage_fence",
      "Fence",
      "exterior",
      "fence",
      [-4.2, 0, 9.8],
      [3.6, 1.2],
      0,
    ),
    slot(
      "cottage_hearth_mantel",
      "Fireplace mantel",
      "interior",
      "cottage_trim ornament tree_decor shelf_decor",
      [0, 1.22, -2.62],
      [1.6, 0.8],
      0,
      "living",
    ),
    slot(
      "cottage_indoor_tree",
      "Corner tree",
      "interior",
      "tree_decor ornament",
      [3.2, 0, -2.3],
      [1.6, 2.4],
      0,
      "living",
    ),
    slot(
      "cottage_wall_art",
      "Painting wall",
      "interior",
      "wall_art",
      [-1.8, 1.75, -2.9],
      [1.2, 0.9],
      0,
      "living",
    ),
    slot(
      "cottage_wall_clock",
      "Clock wall",
      "interior",
      "clock",
      [1.7, 1.9, -2.9],
      [0.7, 0.7],
      0,
      "living",
    ),
    slot(
      "cottage_wall_decor",
      "Side wall",
      "interior",
      "wall_art cottage_trim clock",
      [-3.9, 1.7, 1.2],
      [0.9, 0.9],
      90,
      "living",
    ),
    slot(
      "cottage_shelf_low",
      "Lower shelf",
      "interior",
      "shelf_decor ornament candy",
      [-3.72, 1.12, -1.5],
      [0.7, 0.45],
      90,
      "living",
    ),
    slot(
      "cottage_shelf_high",
      "Upper shelf",
      "interior",
      "shelf_decor ornament",
      [-3.72, 1.75, -1.5],
      [0.7, 0.45],
      90,
      "living",
    ),
    slot(
      "cottage_small_rug",
      "Small rug",
      "interior",
      "rug",
      [-2.6, 0.01, -1.9],
      [1.5, 0.2],
      0,
      "living",
    ),
    slot(
      "cottage_carpet",
      "Carpet",
      "interior",
      "carpet",
      [-0.6, 0.01, 0.2],
      [3.2, 0.2],
      0,
      "living",
    ),
    slot(
      "cottage_sofa",
      "Sofa",
      "interior",
      "sofa",
      [-3.2, 0, 0.7],
      [2.2, 1.1],
      90,
      "living",
    ),
    slot(
      "cottage_coffee_table",
      "Coffee table",
      "interior",
      "coffee_table",
      [-1.5, 0, 0.5],
      [1.2, 0.55],
      90,
      "living",
    ),
    slot(
      "cottage_chair",
      "Armchair",
      "interior",
      "chair",
      [1.7, 0, -1],
      [1.1, 1.2],
      -40,
      "living",
    ),
    slot(
      "cottage_dining",
      "Table",
      "interior",
      "table",
      [2.3, 0, 1.6],
      [1.7, 0.95],
      0,
      "living",
    ),
    slot(
      "cottage_floor_lamp",
      "Floor lamp",
      "interior",
      "lamp",
      [-3.4, 0, 2.4],
      [0.7, 1.8],
      0,
      "living",
    ),
    slot(
      "cottage_ceiling",
      "Ceiling light",
      "interior",
      "ceiling_light",
      [0, 2.45, -0.4],
      [1, 0.6],
      0,
      "living",
    ),
    slot(
      "cottage_fairy_lights",
      "Wall lights",
      "interior",
      "lighting",
      [0, 2.4, -2.9],
      [3.2, 0.5],
      0,
      "living",
    ),
    slot(
      "cottage_bed",
      "Bed",
      "interior",
      "bed",
      [9.6, 0, -1.5],
      [2.4, 1.2],
      0,
      "bedroom",
    ),
    slot(
      "cottage_bedding",
      "Bedsheets",
      "interior",
      "bedding",
      [9.6, 0.56, -1.2],
      [1.7, 0.3],
      0,
      "bedroom",
    ),
    slot(
      "cottage_bedside_lamp",
      "Bedside lamp",
      "interior",
      "lamp",
      [8, 0.62, -2.55],
      [0.5, 0.7],
      0,
      "bedroom",
    ),
    slot(
      "cottage_desk_top",
      "Desk",
      "interior",
      "shelf_decor ornament candy",
      [5.2, 0.8, -2.55],
      [0.6, 0.5],
      0,
      "bedroom",
    ),
    slot(
      "cottage_bedroom_wall",
      "Bedroom wall",
      "interior",
      "wall_art clock cottage_trim",
      [6.7, 1.75, -2.9],
      [1.1, 0.9],
      0,
      "bedroom",
    ),
    slot(
      "cottage_bedroom_rug",
      "Bedroom rug",
      "interior",
      "rug carpet",
      [7.4, 0.01, 0.3],
      [2.4, 0.2],
      0,
      "bedroom",
    ),
    slot(
      "cottage_mirror",
      "Mirror",
      "interior",
      "mirror",
      [10.82, 0, 0],
      [1, 2],
      -90,
      "bedroom",
    ),
    slot(
      "cottage_dressing",
      "Dressing corner",
      "interior",
      "wardrobe_accessory",
      [9.5, 0, 2.2],
      [0.9, 1.7],
      0,
      "bedroom",
    ),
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

  manifest.anchors.forEach((anchor) => {
    const { id, modelTransform, fit } = anchor;
    if (!/^cottage_[a-z0-9_]+$/.test(id))
      errors.push(`Anchor ID must be snake_case starting with cottage_: ${id}`);
    if (seen.has(id)) errors.push(`Duplicate anchor ID: ${id}`);
    seen.add(id);
    if (!scenes.has(anchor.scene))
      errors.push(`Anchor ${id} uses unknown scene ${anchor.scene}`);
    if (anchor.scene === "interior" && !anchor.room)
      errors.push(`Anchor ${id} needs a room`);
    if (anchor.allowedCategories.length === 0)
      errors.push(`Anchor ${id} must allow at least one category`);
    for (const category of anchor.allowedCategories)
      if (!isDecorationCategory(category))
        errors.push(`Anchor ${id} allows unknown category ${category}`);
    if (
      ![...modelTransform.position, modelTransform.scale, ...fit].every(
        Number.isFinite,
      ) ||
      fit[0] <= 0 ||
      fit[1] <= 0
    )
      errors.push(`Anchor ${id} has no usable position or size`);
  });

  return { valid: errors.length === 0, errors };
}
