/**
 * What the world looks like at each of its four stages, as data. One stage
 * drives everything, the common tree included. `null` means "as the village is
 * today": production has no stage yet.
 */

export type VillageStage = 1 | 2 | 3 | 4;
export type HotspotState = "site" | "closed" | "modest" | "open";

/** The first stage at which each scene group is shown. */
export const GROUP_STAGE = {
  "north.yard": 2,
  "north.yard.elves": 3,
  "north.santa.sleigh": 3,
  "north.santa": 4,
  "market.shops": 2,
  "market.lights": 3,
  "east.treelot": 2,
  "west.stable": 2,
  "south.rink": 2,
  "south.snowplay": 2,
  "south.homes": 3,
  "decor.homes": 2,
  "decor.markers": 2,
  "decor.streets": 3,
  "presents.pile": 2,
  "presents.all": 4,
  "figures.standing": 2,
  "figures.kids": 2,
  "figures.carolers": 3,
} as const satisfies Record<string, VillageStage>;
export type GroupId = keyof typeof GROUP_STAGE;

export const hasGroup = (stage: VillageStage | null, group: GroupId): boolean =>
  stage === null || stage >= GROUP_STAGE[group];

const named: Readonly<Record<string, GroupId>> = {
  "elf-workyard-shelter": "north.yard",
  "elf-toy-workbench": "north.yard",
  "elf-wrapping-table": "north.yard",
  santa: "north.santa",
  "mrs-claus": "north.santa",
  "elf-present-carrier": "north.yard.elves",
  "santas-sleigh": "north.santa.sleigh",
  "candy-shop": "market.shops",
  "ornament-shop": "market.shops",
  "christmas-lights-shop": "market.lights",
  "roofline-string-light-run": "market.lights",
  "tree-lot-stand": "east.treelot",
  "a-frame-cut-tree-rack": "east.treelot",
  "tree-netting-baler": "east.treelot",
  "netted-tree-bundle": "east.treelot",
  "cut-fir-in-a-bucket": "east.treelot",
  "parent-with-cut-tree": "east.treelot",
  "rink-board-run": "south.rink",
  "pair-of-ice-skates": "south.rink",
  "kids-snow-fort": "south.snowplay",
  "two-seat-toboggan": "south.snowplay",
  "snowball-pile": "south.snowplay",
  cabin: "south.homes",
  chalet: "south.homes",
  "evergreen-door-wreath": "decor.homes",
  "window-candle": "decor.homes",
  "hung-stocking-set": "decor.homes",
  "icicle-light-run": "decor.homes",
  "porch-rail-garland-run": "decor.homes",
  "candy-cane-path-markers": "decor.markers",
  "giant-lawn-ornament-ball": "decor.streets",
  "gingerbread-house": "decor.streets",
  "christmas-yard-inflatable": "decor.streets",
  "light-up-wireframe-reindeer": "decor.streets",
  "big-wrapped-present": "presents.all",
  "north-pole-treat-table": "figures.standing",
};

/** The group an object belongs to; `null` for what is always there. */
export function groupOf(name: string, x: number, z: number): GroupId | null {
  if (name === "reindeer")
    return z < -10 ? "north.santa.sleigh" : "west.stable";
  if (name === "elf-toymaker")
    return x < -25 ? "west.stable" : "north.yard.elves";
  if (name === "wrapped-present-pile")
    return Math.hypot(x, z) < 8 && x > 0 ? "presents.pile" : "presents.all";
  return named[name] ?? null;
}

/** Lamps and benches spread outwards from the square as the village grows. */
export const LAMPS: Record<VillageStage, number> = {
  1: 10,
  2: 18,
  3: 26,
  4: 26,
};
export const BENCHES: Record<VillageStage, number> = {
  1: 4,
  2: 10,
  3: 16,
  4: 16,
};

export const CROWD: Record<VillageStage, { desktop: number; mobile: number }> =
  {
    1: { desktop: 3, mobile: 2 },
    2: { desktop: 7, mobile: 4 },
    3: { desktop: 13, mobile: 6 },
    4: { desktop: 18, mobile: 8 },
  };

export const GLOW: Record<VillageStage, number> = {
  1: 0.35,
  2: 0.6,
  3: 0.85,
  4: 1,
};

const ACTIVITY_STAGE: readonly (readonly [RegExp, VillageStage])[] = [
  [/^(bench|meet)-|^firewood$/, 1],
  [
    /^(market-stall|cocoa|neighbours|reindeer-care|skating|rinkside|chase|build-snowman|snowball-fight|snow-angels)$/,
    2,
  ],
  [/^(carols|decorate-tree|gift-exchange|family-photo|decorate-door)$/, 3],
  [/^dance$/, 4],
];

export function allowsActivity(
  stage: VillageStage | null,
  venue: string,
): boolean {
  if (stage === null) return true;
  const rule = ACTIVITY_STAGE.find(([pattern]) => pattern.test(venue));
  return stage >= (rule?.[1] ?? 4);
}

const ZONE_STAGE: Readonly<Record<string, VillageStage>> = {
  square: 1,
  junction: 1,
  cottages: 1,
  market: 2,
  cocoa: 2,
  stable: 2,
  rink: 2,
  snow: 2,
  lot: 2,
  choir: 3,
  // The grand crowd spreads out along the streets, over the bridge and up to
  // the sleigh as the village grows.
  plaza: 2,
  avenue: 2,
  ring: 3,
  bridge: 3,
  north: 3,
};
export const allowsZone = (stage: VillageStage | null, zone: string): boolean =>
  stage === null || stage >= (ZONE_STAGE[zone] ?? 1);

type Row = readonly [HotspotState, HotspotState, HotspotState, HotspotState];
const homely: Row = ["modest", "open", "open", "open"];
const later: Row = ["modest", "modest", "open", "open"];
const workshop: Row = ["closed", "modest", "open", "open"];
const stall: Row = ["modest", "open", "open", "open"];
const unbuilt: Row = ["site", "open", "open", "open"];
const shuttered: Row = ["closed", "open", "open", "open"];

/** All 21 hotspots. The common tree is always open; its look follows the stage. */
export const HOTSPOT_STAGES: Readonly<Record<string, Row>> = {
  "common-tree": ["open", "open", "open", "open"],
  "your-cottage": homely,
  "neighbour-cottage": homely,
  "diary-post": homely,
  "notice-board": homely,
  "village-well": homely,
  "post-office": homely,
  "trophy-stand": later,
  "lookout-telescope": later,
  "inventory-shelf": later,
  "santas-workshop": workshop,
  "santas-sack": workshop,
  "market-stall": stall,
  "candy-shop": unbuilt,
  "ornament-shop": unbuilt,
  "tree-lot": unbuilt,
  "lights-shop": ["site", "site", "open", "open"],
  "hot-cocoa-stand": shuttered,
  "reindeer-stable": shuttered,
  "ice-rink": stall,
  "dress-up-snowman": stall,
};

export function hotspotState(
  stage: VillageStage | null,
  id: string,
): HotspotState {
  if (stage === null) return "open";
  return HOTSPOT_STAGES[id]?.[stage - 1] ?? "open";
}

/** A place still under construction, or shuttered, cannot be entered yet. */
export function isLocationLocked(
  stage: VillageStage | null,
  id: string,
): boolean {
  const state = hotspotState(stage, id);
  return state === "site" || state === "closed";
}

export const UNAVAILABLE_MESSAGE: Partial<Record<HotspotState, string>> = {
  site: "Not built yet. This place opens when the village grows.",
  closed: "Closed for now. This place opens when the village grows.",
};

/** The first stage at which a close-up shows each thing around its building. */
const PROP_STAGE: Readonly<Record<string, VillageStage>> = {
  "ornament-shop": 2,
  "candy-shop": 2,
  "christmas-lights-shop": 3,
  "rink-board-run": 2,
  "pair-of-ice-skates": 2,
  snowman: 2,
  "snowball-pile": 2,
  reindeer: 2,
  "a-frame-cut-tree-rack": 2,
  "cut-fir-in-a-bucket": 2,
  "netted-tree-bundle": 2,
  "north-pole-treat-table": 2,
  "evergreen-door-wreath": 2,
  "icicle-light-run": 2,
  "porch-rail-garland-run": 2,
  "candy-cane-path-markers": 2,
  caroler: 3,
  "giant-lawn-ornament-ball": 3,
  "light-up-wireframe-reindeer": 3,
  "village-christmas-tree": 3,
  "wrapped-present-pile": 3,
  "big-wrapped-present": 4,
};

export const showsProp = (stage: VillageStage | null, file: string): boolean =>
  stage === null || stage >= (PROP_STAGE[file.replace(/\.glb$/, "")] ?? 1);
