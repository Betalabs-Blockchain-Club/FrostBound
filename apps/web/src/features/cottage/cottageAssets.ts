import {
  COTTAGE_MANIFEST,
  decorationAssetFile,
  type CottageManifest,
  type CottageSceneId,
} from "@frostbound/contracts";
import exteriorUrl from "../../assets/cottage/cottage-exterior-v1.svg";
import interiorUrl from "../../assets/cottage/cottage-interior-v1.svg";

const SCENE_URLS: Record<string, string> = {
  "cottage-exterior-v1.svg": exteriorUrl,
  "cottage-interior-v1.svg": interiorUrl,
};

/** Every decoration sprite, keyed by file name (item_<id>.svg). */
const DECORATION_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>("../../assets/decorations/item_*.svg", {
      eager: true,
      query: "?url",
      import: "default",
    }),
  ).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1), url]),
);

export function cottageSceneUrl(
  sceneId: CottageSceneId,
  manifest: CottageManifest = COTTAGE_MANIFEST,
): string {
  const scene = manifest.scenes.find((candidate) => candidate.id === sceneId);
  const url = scene && SCENE_URLS[scene.asset];
  if (!url) throw new Error(`No artwork bundled for cottage scene ${sceneId}`);
  return url;
}

/** URL of a catalogue item's sprite, or undefined if it has no art yet. */
export function decorationUrl(assetId: string): string | undefined {
  return DECORATION_URLS[decorationAssetFile(assetId)];
}
