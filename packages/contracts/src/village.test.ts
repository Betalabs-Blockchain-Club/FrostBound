import { describe, expect, it } from "vitest";
import {
  ACTIVITY_CATALOGUE_SNAPSHOT,
  findVillageLocation,
  VILLAGE_MAP_MANIFEST,
  validateVillageManifest,
  type VillageMapManifest,
} from "./index.js";

const clone = (): VillageMapManifest => structuredClone(VILLAGE_MAP_MANIFEST);

describe("village map manifest", () => {
  it("is internally consistent", () => {
    expect(validateVillageManifest(VILLAGE_MAP_MANIFEST)).toEqual({
      valid: true,
      errors: [],
    });
  });

  it("documents a reference box, scaling and layer order", () => {
    expect(VILLAGE_MAP_MANIFEST.reference).toEqual({
      width: 1600,
      height: 1000,
      unit: "percent",
    });
    expect(VILLAGE_MAP_MANIFEST.scaling).toBe("contain");
    expect(VILLAGE_MAP_MANIFEST.layers[0]).toBe("base_artwork");
    expect(VILLAGE_MAP_MANIFEST.layers.indexOf("hotspots")).toBeGreaterThan(
      VILLAGE_MAP_MANIFEST.layers.indexOf("ambient_effects"),
    );
  });

  it("has a location for every activity in the catalogue", () => {
    const missing = ACTIVITY_CATALOGUE_SNAPSHOT.activities
      .map((activity) => activity.locationId)
      .filter((id) => !findVillageLocation(id));
    expect(missing).toEqual([]);
  });

  it("covers the core locations with labels and hotspots", () => {
    for (const id of [
      "village_square",
      "common_tree",
      "player_cottage",
      "christmas_market",
      "wishing_well",
      "hall_of_fame",
      "observatory",
      "frozen_lake",
      "pine_woods",
    ]) {
      const location = findVillageLocation(id);
      expect(location?.enabled, id).toBe(true);
      expect(location?.label.length, id).toBeGreaterThan(0);
    }
  });

  it("keeps optional features present but disabled", () => {
    expect(findVillageLocation("post_office")?.enabled).toBe(false);
    expect(findVillageLocation("kitchen")?.enabled).toBe(false);
  });

  it("only uses percentage coordinates; nothing for free placement", () => {
    for (const location of VILLAGE_MAP_MANIFEST.locations) {
      expect(Object.keys(location.hotspot).sort()).toEqual([
        "height",
        "width",
        "x",
        "y",
      ]);
    }
  });

  describe("validator", () => {
    it("rejects duplicate and non-snake-case IDs", () => {
      const manifest = clone();
      const [first] = manifest.locations;
      manifest.locations = [
        ...manifest.locations,
        {
          ...first!,
          id: first!.id,
          hotspot: { x: 1, y: 88, width: 1, height: 1 },
        },
        {
          ...first!,
          id: "Bad-Id",
          hotspot: { x: 92, y: 40, width: 7, height: 9 },
        },
      ];
      const { errors } = validateVillageManifest(manifest);
      expect(errors).toContain(`Duplicate location ID: ${first!.id}`);
      expect(errors).toContain("Location ID must be snake_case: Bad-Id");
    });

    it("rejects overlapping hotspots", () => {
      const manifest = clone();
      manifest.locations[1]!.hotspot = { ...manifest.locations[0]!.hotspot };
      expect(validateVillageManifest(manifest).errors.join()).toMatch(
        /overlap/,
      );
    });

    it("rejects hotspots in the UI safe areas", () => {
      const manifest = clone();
      manifest.locations[0]!.hotspot = { x: 4, y: 2, width: 20, height: 20 };
      expect(validateVillageManifest(manifest).errors.join()).toMatch(
        /safe area/,
      );
    });

    it("rejects hotspots too small to tap", () => {
      const manifest = clone();
      manifest.locations[0]!.hotspot = { x: 4, y: 14, width: 2, height: 2 };
      expect(validateVillageManifest(manifest).errors.join()).toMatch(
        /minimum tap size/,
      );
    });

    it("rejects hotspots outside the artwork", () => {
      const manifest = clone();
      manifest.locations[0]!.hotspot = { x: 90, y: 14, width: 20, height: 20 };
      expect(validateVillageManifest(manifest).errors.join()).toMatch(
        /outside 0–100/,
      );
    });
  });
});
