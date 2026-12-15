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

  it("offers every outside and inside slot, each with a place and size", () => {
    for (const id of ["porch", "entrance", "garden", "fence", "bed", "mirror"])
      expect(findCottageAnchor(`cottage_${id}`), id).toBeDefined();
    for (const anchor of COTTAGE_MANIFEST.anchors) {
      expect(anchor.modelTransform.position).toHaveLength(3);
      expect(anchor.fit[0]).toBeGreaterThan(0);
      if (anchor.scene === "interior") expect(anchor.room).toBeDefined();
    }
    expect(COTTAGE_MANIFEST.exclusiveAnchors).toBe(true);
  });

  it("gives every anchor allowed categories and a scene", () => {
    for (const anchor of COTTAGE_MANIFEST.anchors) {
      expect(anchor.allowedCategories.length, anchor.id).toBeGreaterThan(0);
      expect(["exterior", "interior"]).toContain(anchor.scene);
    }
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
        { ...first },
        { ...first, id: "roof" },
      ];
      const { errors } = validateCottageManifest(manifest);
      expect(errors).toContain(`Duplicate anchor ID: ${first.id}`);
      expect(errors.join()).toMatch(/starting with cottage_: roof/);
    });

    it("rejects empty or unknown categories", () => {
      const manifest = clone();
      manifest.anchors[0]!.allowedCategories = [];
      manifest.anchors[1]!.allowedCategories = ["building" as never];
      const errors = validateCottageManifest(manifest).errors.join();
      expect(errors).toMatch(/at least one category/);
      expect(errors).toMatch(/unknown category building/);
    });

    it("rejects a slot with no usable size", () => {
      const manifest = clone();
      manifest.anchors[0]!.fit = [0, 1];
      expect(validateCottageManifest(manifest).errors.join()).toMatch(
        /usable position or size/,
      );
    });
  });
});
