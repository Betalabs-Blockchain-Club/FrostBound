import { existsSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { polyforkAssetUrl } from "./focusedEnvironments.js";

const root = new URL("../../../public/assets/", import.meta.url);
const original = new URL("polyfork/kit-christmas-village-fbc27a/", root);
const compressed = new URL("polyfork-opt/kit-christmas-village-fbc27a/", root);
// The raw scene lives outside `public/`, so it is not served.
const rawScene = new URL(
  "../../../test/fixtures/polyfork/scene.glb",
  import.meta.url,
);

describe("compressed models", () => {
  it("has a compressed copy of every kit model", () => {
    const missing = [...readdirSync(original), "scene.glb"].filter(
      (file) => file.endsWith(".glb") && !existsSync(new URL(file, compressed)),
    );
    expect(missing).toEqual([]);
  });

  it("is much smaller than the originals it replaces", () => {
    const size = (dir: URL) =>
      readdirSync(dir)
        .filter((file) => file.endsWith(".glb"))
        .reduce((sum, file) => sum + statSync(new URL(file, dir)).size, 0);
    expect(size(compressed)).toBeLessThan(
      (size(original) + statSync(rawScene).size) * 0.4,
    );
  });

  it("is what the app requests", () => {
    expect(polyforkAssetUrl("scene.glb")).toContain("/assets/polyfork-opt/");
  });
});
