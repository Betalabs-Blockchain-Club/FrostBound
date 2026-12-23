import { externalAssetUrl } from "../../shared/assetUrls.js";
import type { RoomEnvironmentId } from "./environments.js";
import { polyforkAssetUrl } from "./focusedEnvironments.js";

export type Vec3 = readonly [number, number, number];
export type SkyId = "day" | "morning" | "night";

export interface MaterialFix {
  color?: string;
  metalness?: number;
  roughness?: number;
  emissive?: string;
  emissiveIntensity?: number;
}

export interface RoomPlacement {
  url: string;
  position: Vec3;
  /** Rotation about Y in degrees. */
  rotationY?: number;
  scale?: number;
  /** Uniformly scale the model so its height equals this many metres. */
  fitHeight?: number;
  /** Recentre the model on its footprint and stand it on y = 0. */
  center?: boolean;
  /** Applied to cloned materials; cached GLB materials are never changed. */
  material?: MaterialFix;
  /** Animation clip to loop, if the GLB has it. */
  animation?: string;
}

export interface RoomTileSet {
  url: string;
  /** Multiplies the tile's own colour through per-instance colour. */
  tint?: string;
  transforms: readonly { position: Vec3; rotationY?: number }[];
}

export interface RoomLamp {
  position: Vec3;
  color: string;
  intensity: number;
  distance: number;
  /** Draw a small glowing bulb at the light. */
  bulb?: boolean;
}

export interface RoomHotspot {
  label: string;
  position: Vec3;
  /** Opens its own view instead of the room's panel. */
  opens?: "trophy";
}

export interface RoomCamera {
  target: Vec3;
  /** Camera position relative to the target. */
  offset: Vec3;
  /** Horizontal metres that must stay in frame on narrow screens. */
  frameWidth: number;
  /** Maximum orbit to either side, in radians. */
  azimuthLimit: number;
  minPolar: number;
  maxPolar: number;
  minDistance: number;
  maxDistance: number;
}

export interface RoomComposition {
  label: string;
  sky: SkyId;
  outdoor: boolean;
  snow: boolean;
  stars: boolean;
  hemisphere: readonly [string, string, number];
  key: { color: string; intensity: number; position: Vec3 };
  camera: RoomCamera;
  tiles: readonly RoomTileSet[];
  placements: readonly RoomPlacement[];
  fires: readonly Vec3[];
  lamps: readonly RoomLamp[];
  /** The first hotspot opens the route's surface under the route's action name. */
  hotspots: readonly [RoomHotspot, ...RoomHotspot[]];
}

export const ROOM_ASSETS = {
  wall: externalAssetUrl("polyfork/open-plan/plain-wall-segment-143b6d.glb"),
  floor: externalAssetUrl("polyfork/open-plan/oak-plank-floor-tile-70ee12.glb"),
  door: externalAssetUrl("polyfork/open-plan/interior-door-leaf-a02f28.glb"),
  bed: externalAssetUrl("polyfork/open-plan/bed-6e10e8.glb"),
  sofa: externalAssetUrl("polyfork/open-plan/sofa-9c0e7e.glb"),
  armchair: externalAssetUrl("polyfork/open-plan/lounge-armchair-5a72ca.glb"),
  diningTable: externalAssetUrl("polyfork/open-plan/dining-table-7af83a.glb"),
  chair: externalAssetUrl("polyfork/open-plan/dining-chair-530532.glb"),
  rug: externalAssetUrl("polyfork/open-plan/area-rug-5c56e2.glb"),
  bookcase: externalAssetUrl("polyfork/open-plan/alcove-bookcase-83894d.glb"),
  tableLamp: externalAssetUrl("polyfork/open-plan/table-lamp-e25998.glb"),
  desk: externalAssetUrl("polyfork/open-plan/office-desk-021eb3.glb"),
  noticeBoard: externalAssetUrl(
    "polyfork/campground-lake/camp-notice-board-c0be42.glb",
  ),
  bench: externalAssetUrl(
    "polyfork/campground-lake/split-log-bench-289780.glb",
  ),
  campfire: externalAssetUrl(
    "polyfork/campground-lake/stone-ring-campfire-8a0c6f.glb",
  ),
  spruce: externalAssetUrl(
    "polyfork/alpine-and-snow/snow-laden-spruce-36716e.glb",
  ),
  logCabin: externalAssetUrl(
    "polyfork/campground-lake/porch-log-cabin-d2f3ef.glb",
  ),
  chalet: externalAssetUrl("polyfork/alpine-and-snow/alpine-chalet-47d59e.glb"),
  well: externalAssetUrl("polyfork/cozy-farm/stone-well-b2dfcd.glb"),
  fireplace: externalAssetUrl("poly-pizza/quaternius/fireplace-nzxZYIOCIr.glb"),
  book: externalAssetUrl("poly-pizza/quaternius/open-book-JEDMpG0UIR.glb"),
  telescope: externalAssetUrl(
    "poly-pizza/creativetrio/telescope-RjyTCQvA8b.glb",
  ),
  trophy: externalAssetUrl("poly-pizza/creativetrio/trophy-fLy8KmmD1t.glb"),
} as const;

export const SKY_URLS: Readonly<Record<SkyId, string>> = {
  day: externalAssetUrl("kenney/skyboxes/skybox-day.png"),
  morning: externalAssetUrl("kenney/skyboxes/skybox-morning.png"),
  night: externalAssetUrl("kenney/skyboxes/skybox-night.png"),
};

/** Poly Pizza exports are metallic; without an environment map they read black. */
const MATTE: MaterialFix = { metalness: 0, roughness: 0.85 };

const kit = (
  file: string,
  position: Vec3,
  options: Omit<RoomPlacement, "url" | "position"> = {},
): RoomPlacement => ({ url: polyforkAssetUrl(file), position, ...options });

const asset = (
  url: string,
  position: Vec3,
  options: Omit<RoomPlacement, "url" | "position"> = {},
): RoomPlacement => ({ url, position, ...options });

const terrain = kit("terrain.glb", [0.4, -0.35, 0], { scale: 0.36 });
const spruce = (x: number, z: number, height: number) =>
  asset(ROOM_ASSETS.spruce, [x, 0, z], { fitHeight: height });
const lampPost = (x: number, z: number, y = 0) =>
  kit("garland-lamp-post.glb", [x, y, z]);

/**
 * Open-fronted dollhouse shell: oak floor tiles and plain wall segments on the
 * back and both sides, so the camera always looks in through the open front.
 */
function dollhouse(
  width: number,
  depth: number,
  wallTint: string,
  floorTint?: string,
): RoomTileSet[] {
  const halfW = width / 2;
  const halfD = depth / 2;
  const floor: { position: Vec3 }[] = [];
  for (let x = -halfW + 0.5; x < halfW; x += 1)
    for (let z = -halfD + 0.5; z < halfD; z += 1)
      floor.push({ position: [x, 0, z] });
  const walls: { position: Vec3; rotationY?: number }[] = [];
  for (let x = -halfW + 0.5; x < halfW; x += 1)
    walls.push({ position: [x, 0, -halfD - 0.05] });
  for (let z = -halfD + 0.5; z < halfD; z += 1) {
    walls.push({ position: [-halfW - 0.05, 0, z], rotationY: 90 });
    walls.push({ position: [halfW + 0.05, 0, z], rotationY: 90 });
  }
  return [
    {
      url: ROOM_ASSETS.floor,
      ...(floorTint ? { tint: floorTint } : {}),
      transforms: floor,
    },
    { url: ROOM_ASSETS.wall, tint: wallTint, transforms: walls },
  ];
}

const INDOOR_CAMERA: RoomCamera = {
  target: [0, 1.1, -0.6],
  offset: [0, 3.1, 8.4],
  frameWidth: 8.6,
  azimuthLimit: 0.55,
  minPolar: 0.75,
  maxPolar: 1.45,
  minDistance: 4.5,
  maxDistance: 14,
};

const OUTDOOR_CAMERA: RoomCamera = {
  target: [0, 1.4, 0],
  offset: [0, 3.4, 10],
  frameWidth: 10,
  azimuthLimit: 0.8,
  minPolar: 0.7,
  maxPolar: 1.5,
  minDistance: 5,
  maxDistance: 18,
};

const WARM_HEMISPHERE: readonly [string, string, number] = [
  "#ffe9cf",
  "#5b4232",
  1.0,
];
const OAK = "#c99a68";

export const ROOM_COMPOSITIONS: Readonly<
  Record<RoomEnvironmentId, RoomComposition>
> = {
  inventory: {
    label: "Inventory",
    sky: "morning",
    outdoor: false,
    snow: false,
    stars: false,
    hemisphere: WARM_HEMISPHERE,
    key: { color: "#ffe2b8", intensity: 1.2, position: [-4, 9, 6] },
    camera: INDOOR_CAMERA,
    tiles: dollhouse(8, 6, "#c79a6c", OAK),
    placements: [
      kit("toy-shelf.glb", [-2.7, 0, -2.75]),
      asset(ROOM_ASSETS.bookcase, [-0.9, 0, -2.85]),
      kit("wrapped-present-pile.glb", [-3.1, 0, 1.4]),
      kit("big-wrapped-present.glb", [3.2, 0, 1.6], { scale: 0.6 }),
      kit("sack-of-toys.glb", [-2.0, 0, 0.9]),
      kit("elf-wrapping-table.glb", [-0.6, 0, 0.6], { rotationY: 15 }),
      asset(ROOM_ASSETS.rug, [0.9, 0.05, 1.2], { scale: 1.2 }),
      kit("cut-fir-in-a-bucket.glb", [3.4, 0, -1.0]),
      kit("hung-stocking-set.glb", [-2.7, 1.55, -2.85], { scale: 0.5 }),
    ],
    fires: [],
    lamps: [
      {
        position: [0.2, 2.4, 0.2],
        color: "#ffc27a",
        intensity: 9,
        distance: 9,
      },
      {
        position: [1.7, 2.3, -2.2],
        color: "#ffd59a",
        intensity: 5,
        distance: 5,
      },
    ],
    hotspots: [
      { label: "Open your storage shelves", position: [1.7, 2.5, -2.5] },
    ],
  },
  diary: {
    label: "Writing room",
    sky: "morning",
    outdoor: false,
    snow: false,
    stars: false,
    hemisphere: WARM_HEMISPHERE,
    key: { color: "#ffdcae", intensity: 1.0, position: [5, 9, 6] },
    camera: INDOOR_CAMERA,
    tiles: dollhouse(8, 6, "#d6ae82", OAK),
    placements: [
      asset(ROOM_ASSETS.fireplace, [-2.1, 0, -2.62], {
        scale: 0.7,
        material: { color: "#b08a6e", ...MATTE },
      }),
      kit("hung-stocking-set.glb", [-2.1, 1.08, -2.22], { scale: 0.42 }),
      asset(ROOM_ASSETS.desk, [1.5, 0, -1.3]),
      asset(ROOM_ASSETS.book, [1.4, 0.81, -1.25], {
        scale: 0.62,
        material: MATTE,
      }),
      asset(ROOM_ASSETS.tableLamp, [2.0, 0.75, -1.5]),
      kit("window-candle.glb", [0.95, 0.75, -1.5]),
      asset(ROOM_ASSETS.chair, [1.5, 0, -2.05]),
      asset(ROOM_ASSETS.bookcase, [2.5, 0, -2.85]),
      asset(ROOM_ASSETS.bookcase, [3.5, 0, -2.85]),
      asset(ROOM_ASSETS.armchair, [-0.6, 0, -0.9], { rotationY: -35 }),
      asset(ROOM_ASSETS.rug, [-1.5, 0.05, -0.4]),
      kit("cut-fir-in-a-bucket.glb", [-3.4, 0, -2.3]),
      kit("wrapped-present-pile.glb", [-3.2, 0, 0.9], { scale: 0.7 }),
    ],
    fires: [[-2.1, 0.2, -2.45]],
    lamps: [
      {
        position: [2.0, 1.25, -1.45],
        color: "#ffcf8a",
        intensity: 3,
        distance: 4,
      },
    ],
    hotspots: [{ label: "Open your diary", position: [1.4, 1.25, -1.2] }],
  },
  "wishing-well": {
    label: "Snowy wishing well",
    sky: "night",
    outdoor: true,
    snow: true,
    stars: true,
    hemisphere: ["#9fb4e8", "#2b3350", 1.25],
    key: { color: "#c9d8ff", intensity: 1.1, position: [-6, 12, 8] },
    camera: { ...OUTDOOR_CAMERA, target: [0, 1.5, 0] },
    tiles: [],
    placements: [
      terrain,
      asset(ROOM_ASSETS.well, [0, 0, 0], { scale: 1.65 }),
      spruce(-4.6, -3.2, 4.4),
      spruce(4.4, -3.6, 4.8),
      spruce(-6.4, 0.8, 3.6),
      spruce(6.2, 0.4, 3.9),
      lampPost(-2.8, 1.8),
      lampPost(2.8, 1.8),
      asset(ROOM_ASSETS.bench, [0, 0, 3.2], { rotationY: 180 }),
      kit("snowman.glb", [3.8, 0, -0.6], { rotationY: -30 }),
      kit("candy-cane-path-markers.glb", [-1.6, 0.05, 2.4], { rotationY: 90 }),
      kit("candy-cane-path-markers.glb", [1.6, 0.05, 2.4], { rotationY: -90 }),
    ],
    fires: [],
    lamps: [
      {
        position: [-2.8, 3.4, 1.8],
        color: "#ffcf8a",
        intensity: 8,
        distance: 7,
      },
      {
        position: [2.8, 3.4, 1.8],
        color: "#ffcf8a",
        intensity: 8,
        distance: 7,
      },
    ],
    hotspots: [{ label: "Make a wish at the well", position: [0, 3.2, 0.4] }],
  },
  leaderboard: {
    label: "Festive hall",
    sky: "day",
    outdoor: false,
    snow: false,
    stars: false,
    hemisphere: WARM_HEMISPHERE,
    key: { color: "#ffe7c2", intensity: 1.2, position: [-5, 9, 7] },
    camera: { ...INDOOR_CAMERA, frameWidth: 9.6, offset: [0, 3.2, 9.4] },
    tiles: dollhouse(10, 7, "#a54a3c", OAK),
    placements: [
      asset(ROOM_ASSETS.noticeBoard, [0, 0, -3.25], { scale: 1.08 }),
      asset(ROOM_ASSETS.trophy, [-3.1, 1.0, -1.6], {
        fitHeight: 0.75,
        center: true,
        material: {
          color: "#f2c25c",
          metalness: 0.35,
          roughness: 0.45,
          emissive: "#5a3a08",
          emissiveIntensity: 0.6,
        },
      }),
      kit("village-christmas-tree.glb", [3.7, 0, -2.2], { scale: 0.32 }),
      kit("wrapped-present-pile.glb", [3.0, 0, -0.9], { scale: 0.8 }),
      kit("hung-stocking-set.glb", [-3.0, 1.5, -3.45], { scale: 0.45 }),
      asset(ROOM_ASSETS.bench, [-1.3, 0, 1.0]),
      asset(ROOM_ASSETS.bench, [1.3, 0, 1.0]),
      asset(ROOM_ASSETS.rug, [0, 0.05, -1.2], { scale: 1.3 }),
      kit("big-wrapped-present.glb", [-4.1, 0, 0.6], { scale: 0.55 }),
    ],
    fires: [],
    lamps: [
      {
        position: [0, 2.6, -1.4],
        color: "#ffd59a",
        intensity: 10,
        distance: 8,
      },
      {
        position: [-3.1, 2.2, -1.4],
        color: "#ffe3a3",
        intensity: 5,
        distance: 3.5,
      },
    ],
    hotspots: [
      { label: "Inspect Hall of Fame", position: [0, 2.9, -3.0] },
      {
        label: "Inspect Trophy",
        position: [-3.1, 2.1, -1.6],
        opens: "trophy",
      },
    ],
  },
  observatory: {
    label: "Hilltop observatory",
    sky: "night",
    outdoor: true,
    snow: true,
    stars: true,
    hemisphere: ["#8ea6e6", "#1f2640", 1.15],
    key: { color: "#c9d8ff", intensity: 0.9, position: [-6, 12, 8] },
    camera: {
      ...OUTDOOR_CAMERA,
      target: [0, 1.9, 0],
      offset: [0, 1.6, 8.4],
      minPolar: 0.9,
      maxPolar: 1.62,
    },
    tiles: [],
    placements: [
      terrain,
      kit("backyard-deck-module.glb", [0, 0, 0]),
      asset(ROOM_ASSETS.telescope, [0, 0.45, -0.3], {
        fitHeight: 1.55,
        center: true,
        rotationY: -25,
        material: MATTE,
      }),
      kit("folding-lawn-chair.glb", [1.3, 0.45, 0.8], { rotationY: -20 }),
      kit("snowy-owl.glb", [-1.6, 0.45, -1.5], {
        fitHeight: 0.5,
        animation: "Idle",
      }),
      lampPost(-1.7, 1.6, 0.45),
      spruce(-4.6, -3.2, 4.8),
      spruce(4.8, -3.0, 5.2),
      spruce(-6.2, 1.2, 3.6),
      spruce(6.0, 1.0, 3.8),
      kit("snowball-pile.glb", [2.6, 0, 2.3]),
    ],
    fires: [],
    lamps: [
      {
        position: [-1.7, 3.9, 1.6],
        color: "#ffcf8a",
        intensity: 6,
        distance: 6,
      },
    ],
    hotspots: [
      { label: "Look through the telescope", position: [0, 2.4, -0.3] },
    ],
  },
  community: {
    label: "Christmas gathering square",
    sky: "day",
    outdoor: true,
    snow: true,
    stars: false,
    hemisphere: ["#e8f2ff", "#687386", 1.55],
    key: { color: "#fff0d6", intensity: 1.9, position: [-8, 14, 10] },
    camera: { ...OUTDOOR_CAMERA, frameWidth: 11, offset: [0, 4, 11] },
    tiles: [],
    placements: [
      terrain,
      asset(ROOM_ASSETS.campfire, [0, 0, 0.6]),
      asset(ROOM_ASSETS.bench, [-2.0, 0, 0.6], { rotationY: 90 }),
      asset(ROOM_ASSETS.bench, [2.0, 0, 0.6], { rotationY: 90 }),
      asset(ROOM_ASSETS.bench, [0, 0, -1.4]),
      kit("village-christmas-tree.glb", [0.6, 0, -5.2], { scale: 0.62 }),
      asset(ROOM_ASSETS.noticeBoard, [-4.2, 0, -1.6], { rotationY: 25 }),
      kit("caroler.glb", [3.4, 0, -1.4], { rotationY: -30, animation: "Idle" }),
      kit("caroler.glb", [2.4, 0, -2.6], { rotationY: -15, animation: "Idle" }),
      kit("wrapped-present-pile.glb", [2.4, 0, -4.4]),
      lampPost(-5, 2.2),
      lampPost(5, 2.2),
      kit("snowman.glb", [4.6, 0, 1.6], { rotationY: -40 }),
      asset(ROOM_ASSETS.logCabin, [-6.4, 0, -7.6], {
        rotationY: 25,
        scale: 0.6,
      }),
      asset(ROOM_ASSETS.chalet, [6.8, 0, -7.6], {
        rotationY: -25,
        scale: 0.55,
      }),
      spruce(-6.8, -4.2, 4.4),
      spruce(7, -4.2, 4.8),
    ],
    fires: [[0, 0.15, 0.6]],
    lamps: [],
    hotspots: [
      { label: "Read the village notice board", position: [-4.2, 2.9, -1.5] },
    ],
  },
  profile: {
    label: "Your dressing room",
    sky: "morning",
    outdoor: false,
    snow: false,
    stars: false,
    hemisphere: WARM_HEMISPHERE,
    key: { color: "#ffe2b8", intensity: 1.2, position: [4, 9, 6] },
    camera: INDOOR_CAMERA,
    tiles: dollhouse(8, 6, "#9fb0cc", OAK),
    placements: [
      // The furniture is drawn by the wardrobe scene. The bed is at home.
    ],
    fires: [],
    lamps: [
      {
        position: [0, 2.6, 0],
        color: "#ffd9a0",
        intensity: 9,
        distance: 7,
      },
    ],
    hotspots: [{ label: "Change your look", position: [0, 2.4, -0.6] }],
  },
  treasury: {
    label: "Winter treasury",
    sky: "night",
    outdoor: false,
    snow: false,
    stars: true,
    hemisphere: ["#d7dcff", "#3a3446", 1.2],
    key: { color: "#cdd8ff", intensity: 1.1, position: [-5, 9, 6] },
    camera: INDOOR_CAMERA,
    tiles: dollhouse(8, 6, "#7f8dab", "#c8a77c"),
    placements: [
      asset(ROOM_ASSETS.desk, [0, 0, -1.4]),
      asset(ROOM_ASSETS.book, [-0.1, 0.81, -1.35], {
        scale: 0.6,
        material: { color: "#d9c79a", ...MATTE },
      }),
      asset(ROOM_ASSETS.tableLamp, [0.5, 0.75, -1.6]),
      asset(ROOM_ASSETS.chair, [0, 0, -2.15]),
      asset(ROOM_ASSETS.bookcase, [-3.4, 0, -2.85]),
      asset(ROOM_ASSETS.bookcase, [3.4, 0, -2.85]),
      kit("sack-of-toys.glb", [-2.3, 0, -2.2]),
      kit("sack-of-toys.glb", [2.4, 0, -2.0], { rotationY: 40 }),
      kit("wrapped-present-pile.glb", [-3.0, 0, 1.2], { scale: 0.8 }),
      asset(ROOM_ASSETS.rug, [0, 0.05, 0.6], { scale: 1.2 }),
      kit("window-candle.glb", [-0.6, 0.75, -1.6]),
    ],
    fires: [],
    lamps: [
      {
        position: [0.5, 1.3, -1.55],
        color: "#ffcf8a",
        intensity: 4,
        distance: 5,
      },
      {
        position: [0, 2.5, 0.6],
        color: "#ffd59a",
        intensity: 6,
        distance: 7,
      },
    ],
    hotspots: [
      { label: "Open the treasury ledger", position: [-0.1, 1.3, -1.35] },
    ],
  },
};

/** Kit characters standing in for each avatar look in the profile room. */
export const AVATAR_FIGURES: Readonly<
  Record<string, { file: string; height: number; animation?: string }>
> = {
  avatar_01: { file: "snowy-owl.glb", height: 0.9, animation: "Idle" },
  avatar_02: { file: "snowman.glb", height: 1.45 },
  avatar_03: { file: "reindeer.glb", height: 1.6, animation: "Idle" },
  avatar_04: { file: "cut-fir-in-a-bucket.glb", height: 1.6 },
  avatar_05: { file: "caroler.glb", height: 1.6, animation: "Idle" },
  avatar_06: { file: "window-candle.glb", height: 0.9 },
  avatar_07: { file: "big-wrapped-present.glb", height: 1.1 },
  avatar_08: { file: "puffy-coat-kid.glb", height: 1.3, animation: "Idle" },
};

export function avatarFigureUrl(avatarId: string): string {
  return polyforkAssetUrl(
    (AVATAR_FIGURES[avatarId] ?? AVATAR_FIGURES.avatar_01!).file,
  );
}

/** Every file a room loads, so Retry can clear them and selection can preload. */
export function roomAssetUrls(id: RoomEnvironmentId): {
  models: string[];
  textures: string[];
} {
  const composition = ROOM_COMPOSITIONS[id];
  const models = new Set<string>([
    ...composition.tiles.map(({ url }) => url),
    ...composition.placements.map(({ url }) => url),
  ]);
  if (id === "inventory")
    models.add(polyforkAssetUrl("big-wrapped-present.glb"));
  return { models: [...models], textures: [SKY_URLS[composition.sky]] };
}
