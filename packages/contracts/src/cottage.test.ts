import { describe, expect, it } from "vitest";
import {
  canPlaceInAnchor,
  COTTAGE_MANIFEST,
  decorationAssetFile,
  findCottageAnchor,
  validateCottageManifest,
  type CottageManifest,
} from "./index.js";

const clone = (): CottageManifest => structuredClone(COTTAGE_MANIFEST);

describe("cottage manifest", () => {
  it("is internally consistent", () => {
    expect(validateCottageManifest(COTTAGE_MANIFEST)).toEqual({
      valid: true,
      errors: [],
    });
  });

  it("keeps the anchor IDs the market already uses", () => {
    for (const id of [
      "cottage_roof_peak",
      "cottage_window_left",
      "cottage_window_right",
      "cottage_door_wreath",
      "cottage_porch_lantern",
      "cottage_hearth_mantel",
    ])
      expect(findCottageAnchor(id), id).toBeDefined();
  });

  it("has the slots from the village UI guide", () => {
    const types = new Set(COTTAGE_MANIFEST.anchors.map((a) => a.type));
    for (const type of [
      "door",
      "window",
      "roof",
      "yard",
      "indoor_tree",
      "mantel",
    ])
      expect(types.has(type as never), type).toBe(true);
  });

  it("gives every anchor allowed categories and a scene", () => {
    for (const anchor of COTTAGE_MANIFEST.anchors) {
      expect(anchor.allowedCategories.length, anchor.id).toBeGreaterThan(0);
      expect(["exterior", "interior"]).toContain(anchor.scene);
    }
  });

  it("stores placements as anchor IDs, never coordinates", () => {
    // The only geometry is the authored anchor box; there is no x/y a
    // player could supply.
    for (const anchor of COTTAGE_MANIFEST.anchors)
      expect(Object.keys(anchor.box).sort()).toEqual([
        "height",
        "width",
        "x",
        "y",
      ]);
    expect(COTTAGE_MANIFEST.exclusiveAnchors).toBe(true);
  });

  describe("canPlaceInAnchor", () => {
    it("allows only the anchor's categories", () => {
      expect(canPlaceInAnchor("cottage_door_wreath", "cottage_trim")).toBe(
        true,
      );
      expect(canPlaceInAnchor("cottage_door_wreath", "lighting")).toBe(false);
      expect(canPlaceInAnchor("cottage_porch_lantern", "lighting")).toBe(true);
    });

    it("rejects unknown anchors and categories", () => {
      expect(canPlaceInAnchor("cottage_chimney", "ornament")).toBe(false);
      expect(canPlaceInAnchor("cottage_roof_peak", "building")).toBe(false);
    });
  });

  it("names decoration assets item_<id>.svg", () => {
    expect(decorationAssetFile("item_pine_wreath")).toBe(
      "item_pine_wreath.svg",
    );
  });

  describe("validator", () => {
    it("rejects bad and duplicate IDs", () => {
      const manifest = clone();
      const first = manifest.anchors[0]!;
      manifest.anchors = [
        ...manifest.anchors,
        { ...first, box: { x: 1, y: 1, width: 6, height: 8 } },
        { ...first, id: "roof", box: { x: 88, y: 1, width: 6, height: 8 } },
      ];
      const { errors } = validateCottageManifest(manifest);
      expect(errors).toContain(`Duplicate anchor ID: ${first.id}`);
      expect(errors.join()).toMatch(/starting with cottage_: roof/);
    });

    it("rejects overlapping anchors in the same scene", () => {
      const manifest = clone();
      manifest.anchors[1]!.box = { ...manifest.anchors[0]!.box };
      expect(validateCottageManifest(manifest).errors.join()).toMatch(
        /overlap/,
      );
    });

    it("allows the same box in different scenes", () => {
      const manifest = clone();
      const interior = manifest.anchors.find((a) => a.scene === "interior")!;
      const exterior = manifest.anchors.find((a) => a.scene === "exterior")!;
      interior.box = { ...exterior.box };
      expect(validateCottageManifest(manifest).errors.join()).not.toMatch(
        new RegExp(`${interior.id}.*overlap|overlap.*${interior.id}`),
      );
    });

    it("rejects empty or unknown categories", () => {
      const manifest = clone();
      manifest.anchors[0]!.allowedCategories = [];
      manifest.anchors[1]!.allowedCategories = ["building" as never];
      const errors = validateCottageManifest(manifest).errors.join();
      expect(errors).toMatch(/at least one category/);
      expect(errors).toMatch(/unknown category building/);
    });

    it("rejects boxes outside the scene or too small", () => {
      const manifest = clone();
      manifest.anchors[0]!.box = { x: 95, y: 8, width: 12, height: 13 };
      manifest.anchors[1]!.box = { x: 29, y: 52, width: 2, height: 2 };
      const errors = validateCottageManifest(manifest).errors.join();
      expect(errors).toMatch(/outside the scene/);
      expect(errors).toMatch(/minimum tap size/);
    });
  });
});
