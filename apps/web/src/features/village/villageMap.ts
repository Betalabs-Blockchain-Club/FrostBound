import {
  VILLAGE_MAP_MANIFEST,
  type VillageMapLocation,
  type VillageMapManifest,
} from "@frostbound/contracts";
import fallbackUrl from "../../assets/village/village-map-fallback.svg";
import artworkUrl from "../../assets/village/village-map-v1.svg";

/**
 * Resolved asset URLs for the manifest's artwork names. Vite fingerprints
 * and serves these files; swap the imports when final artwork lands.
 */
export const VILLAGE_ASSET_URLS: Record<string, string> = {
  [VILLAGE_MAP_MANIFEST.assets.artwork]: artworkUrl,
  [VILLAGE_MAP_MANIFEST.assets.fallback]: fallbackUrl,
};

export function villageArtworkUrls(
  manifest: VillageMapManifest = VILLAGE_MAP_MANIFEST,
): { artwork: string; fallback: string } {
  const artwork = VILLAGE_ASSET_URLS[manifest.assets.artwork];
  const fallback = VILLAGE_ASSET_URLS[manifest.assets.fallback];
  if (!artwork || !fallback)
    throw new Error(`No artwork bundled for map ${manifest.mapVersion}`);
  return { artwork, fallback };
}

/** CSS aspect ratio of the artwork's reference box, e.g. "1600 / 1000". */
export function villageAspectRatio(
  manifest: VillageMapManifest = VILLAGE_MAP_MANIFEST,
): string {
  return `${manifest.reference.width} / ${manifest.reference.height}`;
}

/**
 * Absolute-positioning style for a hotspot inside a container that has the
 * artwork's aspect ratio. Percentages keep it aligned at every size.
 */
export function hotspotStyle(location: VillageMapLocation): {
  left: string;
  top: string;
  width: string;
  height: string;
} {
  const { x, y, width, height } = location.hotspot;
  return {
    left: `${x}%`,
    top: `${y}%`,
    width: `${width}%`,
    height: `${height}%`,
  };
}
