import { isValidHotspot, type VillageLocation } from "./index.js";

/**
 * FROSTBOUND fixed village map manifest (FB-05).
 *
 * The village is authored artwork; players cannot build, move or edit
 * anything. This manifest is the machine-readable description of that
 * artwork: its coordinate space, the UI safe areas, the render layers and
 * every interactive location with a stable ID and hotspot.
 *
 * Coordinates are percentages (0–100) of the artwork's reference box, so
 * hotspots stay aligned at any rendered size as long as the artwork keeps
 * its aspect ratio. See docs/design/VILLAGE_MAP.md.
 */

export type VillageLocationKind =
  | "shared"
  | "activity"
  | "personal"
  | "social"
  | "commerce"
  | "community"
  | "optional";

export interface VillageMapLocation extends VillageLocation {
  kind: VillageLocationKind;
  /** Short line shown in hover/focus labels. */
  tagline: string;
  /** The feature that opens from this hotspot, e.g. "FB-15". */
  feature: string;
  /** Wallet-gated features still open their panel; the wallet is asked for inside. */
  walletFeature: boolean;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type VillageLayerId =
  | "base_artwork"
  | "ambient_effects"
  | "milestone_overlays"
  | "hotspots"
  | "hud"
  | "panels";

export interface VillageMapManifest {
  mapVersion: string;
  /** The artwork's native size; all coordinates are percent of this box. */
  reference: { width: number; height: number; unit: "percent" };
  /** How the artwork is fitted into its container. */
  scaling: "contain";
  /** Regions kept free of hotspots so HUD and navigation never cover them. */
  safeAreas: { top: number; bottom: number };
  /** Smallest hotspot side, in percent, so targets stay tappable on phones. */
  minHotspotSize: { width: number; height: number };
  /** Render order, back to front. */
  layers: readonly VillageLayerId[];
  assets: {
    artwork: string;
    fallback: string;
  };
  locations: readonly VillageMapLocation[];
}

export const VILLAGE_MAP_MANIFEST: VillageMapManifest = {
  mapVersion: "v1",
  reference: { width: 1600, height: 1000, unit: "percent" },
  scaling: "contain",
  safeAreas: { top: 10, bottom: 10 },
  minHotspotSize: { width: 6, height: 8 },
  layers: [
    "base_artwork",
    "ambient_effects",
    "milestone_overlays",
    "hotspots",
    "hud",
    "panels",
  ],
  assets: {
    artwork: "village-map-v1.svg",
    fallback: "village-map-fallback.svg",
  },
  locations: [
    {
      id: "pine_woods",
      label: "Pine Woods",
      tagline: "Forage winter craft supplies",
      description:
        "A snowy grove at the village edge where players gather pine cones and spices.",
      kind: "activity",
      feature: "FB-18",
      walletFeature: false,
      hotspot: { x: 4, y: 14, width: 20, height: 26 },
      enabled: true,
    },
    {
      id: "common_tree",
      label: "Common Christmas Tree",
      tagline: "Light up the village together",
      description:
        "The shared tree everyone decorates; it grows brighter as community milestones unlock.",
      kind: "community",
      feature: "FB-20",
      walletFeature: false,
      hotspot: { x: 44, y: 16, width: 12, height: 28 },
      enabled: true,
    },
    {
      id: "hall_of_fame",
      label: "Hall of Fame",
      tagline: "Leaderboard and achievements",
      description:
        "Where the village celebrates top contributors and unlocked achievements.",
      kind: "community",
      feature: "FB-20",
      walletFeature: false,
      hotspot: { x: 58, y: 18, width: 14, height: 18 },
      enabled: true,
    },
    {
      id: "observatory",
      label: "Transaction Observatory",
      tagline: "Watch the village's on-chain activity",
      description:
        "A hilltop observatory showing privacy-filtered Polygon Amoy transactions.",
      kind: "commerce",
      feature: "FB-26",
      walletFeature: false,
      hotspot: { x: 78, y: 12, width: 14, height: 22 },
      enabled: true,
    },
    {
      id: "wishing_well",
      label: "Wishing Well",
      tagline: "Make a private or public wish",
      description:
        "Leave a wish for the season, privately, publicly or anonymously.",
      kind: "social",
      feature: "FB-15",
      walletFeature: false,
      hotspot: { x: 27, y: 40, width: 10, height: 13 },
      enabled: true,
    },
    {
      id: "village_square",
      label: "Village Square",
      tagline: "Greetings, notices and Frosty",
      description:
        "The central plaza with the greeting board, where Frosty welcomes new arrivals.",
      kind: "shared",
      feature: "FB-18",
      walletFeature: false,
      hotspot: { x: 38, y: 46, width: 24, height: 16 },
      enabled: true,
    },
    {
      id: "christmas_market",
      label: "Christmas Market",
      tagline: "Browse festive decorations",
      description:
        "Stalls selling decorations; paid items use testnet POL from your own wallet.",
      kind: "commerce",
      feature: "FB-23",
      walletFeature: true,
      hotspot: { x: 70, y: 42, width: 18, height: 18 },
      enabled: true,
    },
    {
      id: "frozen_lake",
      label: "Frozen Lake",
      tagline: "A calm stroll on the boardwalk",
      description: "An icy lake with a boardwalk for daily snowfall walks.",
      kind: "activity",
      feature: "FB-18",
      walletFeature: false,
      hotspot: { x: 4, y: 56, width: 26, height: 22 },
      enabled: true,
    },
    {
      id: "player_cottage",
      label: "Your Cottage",
      tagline: "Decorate your own winter home",
      description:
        "Your assigned cottage, with predefined decoration slots and your private diary.",
      kind: "personal",
      feature: "FB-13",
      walletFeature: false,
      hotspot: { x: 40, y: 66, width: 16, height: 20 },
      enabled: true,
    },
    {
      id: "post_office",
      label: "Post Office",
      tagline: "Send greetings and gifts",
      description:
        "Optional: seasonal greetings, gifting and Secret Santa between players.",
      kind: "optional",
      feature: "FB-28",
      walletFeature: false,
      hotspot: { x: 60, y: 66, width: 12, height: 16 },
      enabled: false,
    },
    {
      id: "kitchen",
      label: "Christmas Kitchen",
      tagline: "Cook recipes together",
      description:
        "Optional: collaborative holiday recipes using gathered ingredients.",
      kind: "optional",
      feature: "FB-29",
      walletFeature: false,
      hotspot: { x: 74, y: 66, width: 12, height: 16 },
      enabled: false,
    },
  ],
};

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/** Checks a manifest's internal consistency; returns all problems found. */
export function validateVillageManifest(manifest: VillageMapManifest): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const { top, bottom } = manifest.safeAreas;
  const seen = new Set<string>();

  manifest.locations.forEach((location, index) => {
    const { id, hotspot } = location;
    if (!/^[a-z][a-z0-9_]*$/.test(id))
      errors.push(`Location ID must be snake_case: ${id}`);
    if (seen.has(id)) errors.push(`Duplicate location ID: ${id}`);
    seen.add(id);
    if (!location.label.trim()) errors.push(`Location ${id} needs a label`);
    if (!isValidHotspot(location))
      errors.push(`Hotspot for ${id} is outside 0–100 or empty`);
    if (hotspot.y < top || hotspot.y + hotspot.height > 100 - bottom)
      errors.push(`Hotspot for ${id} enters a UI safe area`);
    if (
      hotspot.width < manifest.minHotspotSize.width ||
      hotspot.height < manifest.minHotspotSize.height
    )
      errors.push(`Hotspot for ${id} is smaller than the minimum tap size`);

    manifest.locations.slice(index + 1).forEach((other) => {
      if (overlaps(hotspot, other.hotspot))
        errors.push(`Hotspots for ${id} and ${other.id} overlap`);
    });
  });

  return { valid: errors.length === 0, errors };
}

export function findVillageLocation(
  id: string,
  manifest: VillageMapManifest = VILLAGE_MAP_MANIFEST,
): VillageMapLocation | undefined {
  return manifest.locations.find((location) => location.id === id);
}
