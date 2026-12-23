/**
 * What the first playable village needs, as readiness tasks. Everything here
 * loads through the same drei/R3F caches the village reads, with the exact
 * same keys, so nothing downloads twice and the village mounts without a gap.
 * Distant or optional models (focused locations, other rooms, shops, the
 * dressing room) are deliberately absent: they load after entry.
 */
import { useGLTF } from "@react-three/drei";
import {
  DEFAULT_APPEARANCE,
  type AvatarAppearance,
} from "@frostbound/contracts";
import type { ReadinessTask } from "./readiness.js";

/**
 * `useGLTF` is a suspense hook: while a file loads it throws the promise, and
 * once loaded it returns the cached result. It uses no React state, so calling
 * it outside a component is a plain "load and await" on the very cache entry
 * the village will read. (Aliased so it is not mistaken for a hook call.)
 */
const readCached = useGLTF as unknown as (urls: string | string[]) => unknown;

export async function loadGltf(urls: string | string[]): Promise<void> {
  // One lap loads, a second reads the cached result or rethrows its error.
  for (let lap = 0; lap < 3; lap += 1) {
    try {
      readCached(urls);
      return;
    } catch (thrown) {
      if (typeof (thrown as PromiseLike<unknown>)?.then !== "function")
        throw thrown;
      await thrown;
    }
  }
  throw new Error("Model did not finish loading");
}

export function gltfTask(
  id: string,
  label: string,
  urls: string | string[],
  weight: number,
): ReadinessTask {
  return {
    id,
    label,
    weight,
    run: () => loadGltf(urls),
    // A failed entry is cached; clear it so a retry fetches again.
    reset: () => useGLTF.clear(urls),
  };
}

export interface VillageReadinessInput {
  /** Loads the player's saved look; resolves to it, rejects on failure. */
  getAvatar: () => Promise<AvatarAppearance>;
  /** Receives the saved look so every 3D view shares it. */
  onAvatar: (look: AvatarAppearance) => void;
}

export function villageTasks(input: VillageReadinessInput): ReadinessTask[] {
  // Importing the village screen runs its own module-level preloads (scene,
  // Frosty, props) and fetches the code chunk the app is about to render.
  let screen: Promise<unknown> | null = null;
  const loadScreen = () =>
    (screen ??= import("../village3d/Village3DScreen.js")).catch((error) => {
      screen = null;
      throw error;
    });
  let assets: Promise<typeof import("./villageModels.js")> | null = null;
  const loadModels = () =>
    (assets ??= import("./villageModels.js")).catch((error) => {
      assets = null;
      throw error;
    });
  const models =
    (pick: (m: typeof import("./villageModels.js")) => string | string[]) =>
    async () => {
      const m = await loadModels();
      await loadGltf(pick(m));
    };
  const resetModels =
    (pick: (m: typeof import("./villageModels.js")) => string | string[]) =>
    () => {
      void loadModels().then((m) => useGLTF.clear(pick(m)));
    };
  const model = (
    id: string,
    label: string,
    weight: number,
    pick: (m: typeof import("./villageModels.js")) => string | string[],
  ): ReadinessTask => ({
    id,
    label,
    weight,
    run: models(pick),
    reset: resetModels(pick),
  });

  let figure: Promise<unknown> | null = null;
  return [
    {
      id: "village-code",
      label: "The village",
      weight: 3,
      run: async () => void (await loadScreen()),
      reset: () => (screen = null),
    },
    model("scene", "The village streets", 8, (m) => m.SCENE_URL),
    model("props", "Village buildings", 3, (m) => m.PROP_URLS),
    model("additions", "Village additions", 3, (m) => m.ADDITION_URLS),
    model("frosty", "Frosty", 1, (m) => m.FROSTY_URL),
    model("decorations", "Christmas decorations", 4, (m) => m.DECOR_URLS),
    model("villagers", "The villagers", 4, (m) => m.VILLAGER_URLS),
    model("cast", "The village choir", 1, (m) => m.CAST_MODEL_URLS),
    {
      id: "player",
      label: "Your character",
      weight: 3,
      run: async () => {
        // The saved look is optional data: without it the default is used,
        // exactly as before. The character's own files are not optional.
        const look = await input.getAvatar().then(
          (saved) => {
            input.onAvatar(saved);
            return saved;
          },
          () => DEFAULT_APPEARANCE,
        );
        const { buildFigure } = await import("../avatar/assets.js");
        await (figure ??= buildFigure(look).catch((error) => {
          figure = null;
          throw error;
        }));
      },
      reset: () => (figure = null),
    },
    {
      id: "fonts",
      label: "Fonts",
      weight: 1,
      run: async () => {
        await document.fonts?.ready;
      },
    },
  ];
}
