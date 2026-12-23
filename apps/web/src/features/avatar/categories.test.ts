import { describe, expect, it } from "vitest";
import {
  AVATAR_BODIES,
  AVATAR_OUTFITS,
  fitsBody,
  wardrobeItem,
} from "@frostbound/contracts";
import { CATEGORIES, hairFor, putOn, trail, type Node } from "./categories.js";

const offered = (nodes: Node[], body: (typeof AVATAR_BODIES)[number]) =>
  nodes.flatMap((node): string[] => [
    ...(node.items?.(body) ?? []),
    ...offered(node.children ?? [], body),
  ]);

describe("wardrobe menu", () => {
  it("has six main categories", () => {
    expect(CATEGORIES.map((c) => c.name)).toEqual([
      "Outfits",
      "Tops",
      "Bottoms",
      "Footwear",
      "Accessories",
      "Appearance",
    ]);
    expect(trail(["appearance", "hair"]).at(-1)?.name).toBe("Hair style");
  });

  it("offers each body a short list of things that fit it", () => {
    for (const body of AVATAR_BODIES) {
      const ids = offered(CATEGORIES, body);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBeLessThanOrEqual(28);
      expect(hairFor(body).length).toBeGreaterThanOrEqual(4);
      for (const id of ids) {
        expect(wardrobeItem(id), id).toBeDefined();
        expect(fitsBody(id, body), `${body} ${id}`).toBe(true);
      }
    }
  });

  it("offers the skirt and facial hair only where they suit", () => {
    expect(offered(CATEGORIES, "adult")).not.toContain("pleated-skirt");
    expect(offered(CATEGORIES, "adult-fem")).toContain("pleated-skirt");
    expect(offered(CATEGORIES, "adult-fem")).not.toContain("full-beard");
  });

  it("swaps tops so the chosen one is the one you see", () => {
    const layered = { top: "shirt", coat: "jumper" };
    expect(putOn(layered, wardrobeItem("shirt")!)).toEqual({ top: "shirt" });
    expect(putOn({}, wardrobeItem("hoodie")!)).toEqual({
      top: "shirt",
      coat: "hoodie",
    });
  });

  it("can wear every ready-made outfit on every body", () => {
    for (const outfit of AVATAR_OUTFITS)
      for (const id of Object.values(outfit.wear))
        for (const body of AVATAR_BODIES) expect(fitsBody(id, body)).toBe(true);
  });
});
