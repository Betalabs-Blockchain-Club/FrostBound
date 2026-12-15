/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { COTTAGE_MANIFEST } from "@frostbound/contracts";
import { describe, expect, it } from "vitest";
import { cottageSceneUrl } from "./cottageAssets.js";

const dir = (name: string) => new URL(`../../assets/${name}/`, import.meta.url);
const read = (folder: string, file: string) =>
  readFileSync(new URL(file, dir(folder)), "utf8");
const sprites = readdirSync(dir("decorations")).filter((f) =>
  f.endsWith(".svg"),
);

describe("cottage scene artwork", () => {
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
