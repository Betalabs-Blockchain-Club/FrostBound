/// <reference types="node" />
import { readFileSync } from "node:fs";
import { VILLAGE_MAP_MANIFEST } from "@frostbound/contracts";
import { describe, expect, it } from "vitest";
import { hotspotStyle, villageAspectRatio } from "./villageMap.js";

const asset = (name: string) =>
  readFileSync(
    new URL(`../../assets/village/${name}`, import.meta.url),
    "utf8",
  );

describe("village map assets", () => {
  it.each([
    VILLAGE_MAP_MANIFEST.assets.artwork,
    VILLAGE_MAP_MANIFEST.assets.fallback,
  ])("%s matches the manifest's reference box", (name) => {
    const svg = asset(name);
    const { width, height } = VILLAGE_MAP_MANIFEST.reference;
    expect(svg).toContain(`viewBox="0 0 ${width} ${height}"`);
    expect(svg).toMatch(/<title[^>]*>[^<]+<\/title>/);
  });

  it("keeps the artwork optimized (under 100 KB)", () => {
    expect(
      Buffer.byteLength(asset(VILLAGE_MAP_MANIFEST.assets.artwork)),
    ).toBeLessThan(100 * 1024);
  });

  it("keeps the fallback tiny (under 2 KB)", () => {
    expect(
      Buffer.byteLength(asset(VILLAGE_MAP_MANIFEST.assets.fallback)),
    ).toBeLessThan(2 * 1024);
  });

  it("contains no scripts or external references", () => {
    for (const name of Object.values(VILLAGE_MAP_MANIFEST.assets)) {
      const svg = asset(name);
      expect(svg).not.toMatch(/<script|href="http|xlink:href/i);
    }
  });
});

describe("hotspot positioning", () => {
  it("uses the reference aspect ratio", () => {
    expect(villageAspectRatio()).toBe("1600 / 1000");
  });

  it("maps manifest percentages straight to CSS", () => {
    const square = VILLAGE_MAP_MANIFEST.locations.find(
      (location) => location.id === "village_square",
    )!;
    expect(hotspotStyle(square)).toEqual({
      left: "38%",
      top: "46%",
      width: "24%",
      height: "16%",
    });
  });
});
