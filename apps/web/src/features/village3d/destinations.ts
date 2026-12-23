/*
 * Every place the game can take you. The map's hotspots and the village guide
 * both come from here, so the two always offer the same things.
 */
import {
  VILLAGE_LOCATIONS,
  type VillageLocationId,
  type VillageLocationPath,
} from "./locations.js";

export interface Destination {
  id: VillageLocationId | "moderation" | "chain";
  name: string;
  path: VillageLocationPath | "/admin" | "/admin/chain";
  /** A place has a hotspot on the map; a menu destination does not. */
  type: "place" | "menu";
  hotspot: VillageLocationId | null;
  /** Offered to staff only; the server enforces the same. */
  staffOnly?: boolean;
}

/** Guide entries, in the order shown. */
const NAMES: Record<VillageLocationId, string> = {
  "your-cottage": "Your Cottage",
  "candy-shop": "Candy Shop",
  "ornament-shop": "Ornament Shop",
  "lights-shop": "Christmas Lights Shop",
  "market-stall": "Christmas Market Stall",
  "tree-lot": "Christmas Tree Lot",
  "common-tree": "Village Tree",
  "ice-rink": "Ice Rink",
  "reindeer-stable": "Reindeer Stable",
  "inventory-shelf": "Inventory",
  "diary-post": "Diary",
  "village-well": "Wishing Well",
  "trophy-stand": "Leaderboard & Achievements",
  "lookout-telescope": "Observatory",
  "notice-board": "Community",
  "dress-up-snowman": "Profile",
  "santas-workshop": "Purchase History",
  "post-office": "Post Office",
  "santas-sack": "Secret Santa",
  "hot-cocoa-stand": "Kitchen",
  "neighbour-cottage": "Visit a public cottage",
};

export const DESTINATIONS: readonly Destination[] = [
  ...(Object.keys(NAMES) as VillageLocationId[]).map((id): Destination => {
    const location = VILLAGE_LOCATIONS.find((entry) => entry.id === id)!;
    return {
      id,
      name: NAMES[id],
      path: location.path,
      type: "place",
      hotspot: id,
    };
  }),
  {
    id: "moderation",
    name: "Admin",
    path: "/admin",
    type: "menu",
    hotspot: null,
    staffOnly: true,
  },
  {
    id: "chain",
    name: "Chain",
    path: "/admin/chain",
    type: "menu",
    hotspot: null,
    staffOnly: true,
  },
];

export type MenuEntry = Destination;

/**
 * What the guide lists: every implemented place, for every player, from
 * Level 1. Only the staff tools are limited, and the server enforces that too.
 */
export function guideEntries(access: { isStaff: boolean }): MenuEntry[] {
  return DESTINATIONS.filter(
    (destination) => !destination.staffOnly || access.isStaff,
  ).map((destination) => ({ ...destination }));
}
