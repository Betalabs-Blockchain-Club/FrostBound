/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { COTTAGE_MANIFEST } from "@frostbound/contracts";
import { describe, expect, it } from "vitest";
import {
  anchorStyle,
  cottageAspectRatio,
  cottageSceneUrl,
  spriteObjectPosition,
} from "./cottageAssets.js";

const dir = (name: string) => new URL(`../../assets/${name}/`, import.meta.url);
const read = (folder: string, file: string) =>
  readFileSync(new URL(file, dir(folder)), "utf8");
const sprites = readdirSync(dir("decorations")).filter((f) =>
  f.endsWith(".svg"),
);

describe("cottage scene artwork", () => {
  it.each(COTTAGE_MANIFEST.scenes.map((scene) => [scene.asset]))(
    "%s matches the reference box",
    (asset) => {
      const { width, height } = COTTAGE_MANIFEST.reference;
      const svg = read("cottage", asset);
      expect(svg).toContain(`viewBox="0 0 ${width} ${height}"`);
      expect(svg).toMatch(/<title[^>]*>[^<]+<\/title>/);
      expect(Buffer.byteLength(svg)).toBeLessThan(60 * 1024);
    },
  );

  it("resolves a URL for every scene", () => {
    for (const scene of COTTAGE_MANIFEST.scenes)
      expect(cottageSceneUrl(scene.id)).toBeTruthy();
  });
});

describe("decoration sprites", () => {
  it("exist", () => {
    expect(sprites.length).toBeGreaterThan(0);
  });

  it.each(sprites.map((file) => [file]))(
    "%s follows the naming and size convention",
    (file) => {
      const { prefix, viewBox, maxBytes } = COTTAGE_MANIFEST.itemAssets;
      const svg = read("decorations", file);
      expect(file).toMatch(new RegExp(`^${prefix}[a-z0-9_]+\\.svg$`));
      expect(svg).toContain(`viewBox="${viewBox}"`);
      expect(svg).toMatch(/<title[^>]*>[^<]+<\/title>/);
      expect(Buffer.byteLength(svg)).toBeLessThanOrEqual(maxBytes);
      // Transparent background: no full-canvas backdrop rectangle.
      expect(svg).not.toMatch(/<rect[^>]*width="128"[^>]*height="128"/);
    },
  );

  it("contain no scripts or external references", () => {
    for (const file of sprites)
      expect(read("decorations", file)).not.toMatch(
        /<script|href="http|xlink:href/i,
      );
  });
});

describe("anchor positioning", () => {
  it("uses the reference aspect ratio", () => {
    expect(cottageAspectRatio()).toBe("1200 / 900");
  });

  it("maps anchor boxes and pivots to CSS", () => {
    const door = COTTAGE_MANIFEST.anchors.find(
      (a) => a.id === "cottage_door_wreath",
    )!;
    expect(anchorStyle(door)).toEqual({
      left: "45%",
      top: "61%",
      width: "10%",
      height: "12%",
      zIndex: 2,
    });
    expect(spriteObjectPosition(door)).toBe("50% 50%");
    const roof = COTTAGE_MANIFEST.anchors.find(
      (a) => a.id === "cottage_roof_peak",
    )!;
    expect(spriteObjectPosition(roof)).toBe("50% 100%");
  });
});
