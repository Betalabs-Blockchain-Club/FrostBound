import type { QuestLocality } from "@frostbound/contracts";

export const LOCALITY_NAMES: Record<QuestLocality, string> = {
  market: "Marketplace",
  kitchen: "Cocoa Kitchen",
  workshop: "Santa's Workshop",
  tree: "Common Tree",
  rink: "Ice Rink",
  stable: "Reindeer Stable",
  snow: "Snow Play",
  cottage: "Cottage",
  postoffice: "Post Office",
  observatory: "Observatory",
};

/** Village hotspots that belong to a locality; the rest have no quests. */
const HOTSPOTS: Readonly<Record<string, QuestLocality>> = {
  "candy-shop": "market",
  "ornament-shop": "market",
  "lights-shop": "market",
  "market-stall": "market",
  "tree-lot": "market",
  "hot-cocoa-stand": "kitchen",
  "santas-workshop": "workshop",
  "common-tree": "tree",
  "ice-rink": "rink",
  "reindeer-stable": "stable",
  "dress-up-snowman": "snow",
  "your-cottage": "cottage",
  "post-office": "postoffice",
  "lookout-telescope": "observatory",
};

/** For visits that came by menu or address rather than by hotspot. */
const PATHS: Readonly<Record<string, QuestLocality>> = {
  "/market": "market",
  "/shops/candy-shop": "market",
  "/shops/ornament-shop": "market",
  "/shops/lights-shop": "market",
  "/shops/market-stall": "market",
  "/shops/tree-lot": "market",
  "/kitchen": "kitchen",
  "/tree": "tree",
  "/activities": "rink",
  "/reindeer-stable": "stable",
  "/cottage": "cottage",
  "/post-office": "postoffice",
  "/observatory": "observatory",
};

export function localityFor(
  hotspot: string | null | undefined,
  path: string,
): QuestLocality | null {
  if (hotspot) return HOTSPOTS[hotspot] ?? null;
  return PATHS[path] ?? null;
}
