import { describe, expect, it } from "vitest";
import {
  fixtures,
  isApiError,
  isDecorationCompatible,
  isValidHotspot,
  isValidWei,
  type VillageLocation,
} from "./index.js";

describe("shared contracts", () => {
  it("recognizes the documented API error envelope", () => {
    expect(isApiError(fixtures.apiError)).toBe(true);
    expect(
      isApiError({ error: { message: "missing code" }, requestId: "r1" }),
    ).toBe(false);
  });

  it("keeps hotspot rectangles inside the percentage coordinate space", () => {
    const good: VillageLocation = {
      id: "tree",
      label: "Tree",
      description: "",
      hotspot: { x: 10, y: 20, width: 30, height: 40 },
      enabled: true,
    };
    const bad: VillageLocation = {
      ...good,
      hotspot: { x: 90, y: 20, width: 20, height: 40 },
    };
    expect(isValidHotspot(good)).toBe(true);
    expect(isValidHotspot(bad)).toBe(false);
  });

  it("checks fixed-anchor compatibility and integer wei amounts", () => {
    expect(
      isDecorationCompatible(fixtures.inventoryItem, fixtures.decorationAnchor),
    ).toBe(true);
    expect(
      isDecorationCompatible(
        { ...fixtures.inventoryItem, quantity: 0 },
        fixtures.decorationAnchor,
      ),
    ).toBe(false);
    expect(isValidWei("5000000000000000")).toBe(true);
    expect(isValidWei("0.005")).toBe(false);
  });
});
