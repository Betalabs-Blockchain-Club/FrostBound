import type { FocusedLocationId } from "./focusedEnvironments.js";

/** Dedicated rooms that have no physical object in the original village. */
export const ROOM_ENVIRONMENT_IDS = [
  "inventory",
  "diary",
  "wishing-well",
  "leaderboard",
  "observatory",
  "community",
  "profile",
  "treasury",
] as const;

export type RoomEnvironmentId = (typeof ROOM_ENVIRONMENT_IDS)[number];

export type SceneEnvironment =
  | { kind: "village-location"; id: FocusedLocationId }
  | { kind: "room"; id: RoomEnvironmentId };

export type SurfaceTheme =
  | "board"
  | "book"
  | "cabin"
  | "counter"
  | "gilt"
  | "noticeboard"
  | "storefront"
  | "chest"
  | "frost"
  | "journal"
  | "ledger"
  | "letter"
  | "manuscript"
  | "mirror"
  | "parchment"
  | "starchart";

export interface FeatureSurfaceMeta {
  /** Title shown on the in-world surface. */
  title: string;
  /** Accessible name of the primary hotspot that opens the surface. */
  action: string;
  theme: SurfaceTheme;
}

interface FeatureRoute {
  environment: SceneEnvironment;
  surface: FeatureSurfaceMeta;
}

const location = (id: FocusedLocationId): SceneEnvironment => ({
  kind: "village-location",
  id,
});
const room = (id: RoomEnvironmentId): SceneEnvironment => ({
  kind: "room",
  id,
});

const FEATURE_ROUTES: Readonly<Record<string, FeatureRoute>> = {
  "/market": {
    environment: location("market-stall"),
    surface: {
      title: "Christmas Market Stall",
      action: "Browse the shop",
      theme: "storefront",
    },
  },
  "/shops/candy-shop": {
    environment: location("candy-shop"),
    surface: {
      title: "Candy Shop",
      action: "Browse the shop",
      theme: "storefront",
    },
  },
  "/shops/ornament-shop": {
    environment: location("ornament-shop"),
    surface: {
      title: "Ornament Shop",
      action: "Browse the shop",
      theme: "storefront",
    },
  },
  "/shops/lights-shop": {
    environment: location("lights-shop"),
    surface: {
      title: "Christmas Lights Shop",
      action: "Browse the shop",
      theme: "storefront",
    },
  },
  "/shops/market-stall": {
    environment: location("market-stall"),
    surface: {
      title: "Christmas Market Stall",
      action: "Browse the shop",
      theme: "storefront",
    },
  },
  "/shops/tree-lot": {
    environment: location("tree-lot"),
    surface: {
      title: "Christmas Tree Lot",
      action: "Browse the shop",
      theme: "storefront",
    },
  },
  "/tree": {
    environment: location("common-tree"),
    surface: {
      title: "Common Christmas Tree",
      action: "Visit the tree's offerings",
      theme: "cabin",
    },
  },
  "/activities": {
    environment: location("ice-rink"),
    surface: {
      title: "Activities & Quests",
      action: "Join in",
      theme: "noticeboard",
    },
  },
  "/reindeer-stable": {
    environment: location("reindeer-stable"),
    surface: {
      title: "Reindeer Stable",
      action: "Join in",
      theme: "cabin",
    },
  },
  "/cottage": {
    environment: location("your-cottage"),
    surface: {
      title: "Your Cottage",
      action: "Open your cottage door",
      theme: "cabin",
    },
  },
  "/visit-cottage": {
    environment: location("neighbour-cottage"),
    surface: {
      title: "Visit a cottage",
      action: "Knock on a neighbour's door",
      theme: "cabin",
    },
  },
  "/post-office": {
    environment: location("post-office"),
    surface: {
      title: "Village Post Office",
      action: "Open the mailbox",
      theme: "counter",
    },
  },
  "/secret-santa": {
    environment: location("santas-sack"),
    surface: {
      title: "Secret Santa",
      action: "Open the Secret Santa satchel",
      theme: "manuscript",
    },
  },
  "/kitchen": {
    environment: location("hot-cocoa-stand"),
    surface: {
      title: "Community Kitchen",
      action: "Read the cocoa recipes",
      theme: "cabin",
    },
  },
  "/inventory": {
    environment: room("inventory"),
    surface: {
      title: "Inventory",
      action: "Open your storage shelves",
      theme: "chest",
    },
  },
  "/diary": {
    environment: room("diary"),
    surface: {
      title: "Your Diary",
      action: "Open your diary",
      theme: "journal",
    },
  },
  "/wishes": {
    environment: room("wishing-well"),
    surface: {
      title: "Wishing Well",
      action: "Make a wish at the well",
      theme: "frost",
    },
  },
  "/leaderboard": {
    environment: room("leaderboard"),
    surface: {
      title: "Hall of Fame",
      action: "Inspect Hall of Fame",
      theme: "gilt",
    },
  },
  "/observatory": {
    environment: room("observatory"),
    surface: {
      title: "Transaction Observatory",
      action: "Look through the telescope",
      theme: "starchart",
    },
  },
  "/purchases": {
    environment: room("treasury"),
    surface: {
      title: "Purchase History",
      action: "Open your receipts",
      theme: "ledger",
    },
  },
  "/community": {
    environment: room("community"),
    surface: {
      title: "Community wishes",
      action: "Read the village notice board",
      theme: "noticeboard",
    },
  },
  "/admin": {
    environment: room("community"),
    surface: {
      title: "Admin workspace",
      action: "Open the admin workspace",
      theme: "ledger",
    },
  },
  "/admin/village": {
    environment: room("community"),
    surface: {
      title: "Admin workspace",
      action: "Open the admin workspace",
      theme: "ledger",
    },
  },
  "/admin/gameplay": {
    environment: room("community"),
    surface: {
      title: "Admin workspace",
      action: "Open the admin workspace",
      theme: "ledger",
    },
  },
  "/admin/events": {
    environment: room("community"),
    surface: {
      title: "Admin workspace",
      action: "Open the admin workspace",
      theme: "ledger",
    },
  },
  "/admin/shops": {
    environment: room("community"),
    surface: {
      title: "Admin workspace",
      action: "Open the admin workspace",
      theme: "ledger",
    },
  },
  "/admin/moderation": {
    environment: room("community"),
    surface: {
      title: "Admin workspace",
      action: "Open the admin workspace",
      theme: "ledger",
    },
  },
  "/admin/chain": {
    environment: room("treasury"),
    surface: {
      title: "Chain",
      action: "Open the treasury ledger",
      theme: "ledger",
    },
  },
  "/profile": {
    environment: room("profile"),
    surface: {
      title: "Your profile",
      action: "Change your look",
      theme: "mirror",
    },
  },
};

/** The single route → 3D environment mapping. `null` keeps the open village. */
export function environmentForFeaturePath(
  path: string,
): SceneEnvironment | null {
  return FEATURE_ROUTES[path]?.environment ?? null;
}

/** Themed in-world surface for a feature route, or `null` for the village. */
export function featureSurfaceForPath(path: string): FeatureSurfaceMeta | null {
  return FEATURE_ROUTES[path]?.surface ?? null;
}

export function environmentKey(environment: SceneEnvironment | null): string {
  return environment ? `${environment.kind}:${environment.id}` : "village";
}

/** Dispatched after a wish is saved so the well can celebrate it. */
export const WISH_SUBMITTED_EVENT = "frostbound:wish-submitted";
