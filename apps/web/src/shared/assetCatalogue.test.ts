import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import catalogue from "../../asset-catalogue/catalogue.json";

const publicAssets = new URL("../../public/assets/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, publicAssets));

describe("third-party asset catalogue", () => {
  it("matches every downloaded file by size and hash", () => {
    for (const asset of catalogue.assets) {
      const bytes = read(asset.file);
      expect(bytes.length, asset.id).toBe(asset.bytes);
      expect(createHash("sha256").update(bytes).digest("hex"), asset.id).toBe(
        asset.sha256,
      );
    }
  });

  it("lists every model and sky under external/", () => {
    const onDisk = readdirSync(new URL("external/", publicAssets), {
      recursive: true,
      encoding: "utf8",
    })
      .filter((path) => /\.(glb|png)$/.test(path))
      .map((path) => `external/${path.replaceAll("\\", "/")}`);
    expect(onDisk.sort()).toEqual(
      catalogue.assets.map(({ file }) => file).sort(),
    );
  });

  it("credits every attribution-required asset", () => {
    const credits = read("external/CREDITS.txt").toString("utf8");
    for (const asset of catalogue.assets) {
      if (asset.license !== "CC-BY-4.0") continue;
      expect(asset.attribution, asset.id).toBeTruthy();
      expect(credits, asset.id).toContain(asset.attribution!);
    }
  });

  it("serves no Polyfork-licence-only source files", () => {
    const served = readdirSync(new URL("polyfork/", publicAssets), {
      recursive: true,
      encoding: "utf8",
    });
    expect(served.filter((path) => /\.mjs$|_internal/.test(path))).toEqual([]);
    expect(existsSync(new URL("external/CREDITS.txt", publicAssets))).toBe(
      true,
    );
  });
});
