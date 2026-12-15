import { existsSync } from "node:fs";
import {
  canPlaceInAnchor,
  COTTAGE_MANIFEST,
  decorationAssetFile,
  findCottageAnchor,
} from "@frostbound/contracts";
import { describe, expect, it } from "vitest";
import { AUTHORITATIVE_MARKET_CATALOGUE } from "./catalogue.js";

/**
 * Cross-checks the market catalogue (FB-23) against the cottage anchor
 * manifest and decoration assets (FB-06), so an item can never point at a
 * slot that doesn't exist, doesn't accept it, or has no artwork.
 */
describe("market catalogue vs cottage anchors", () => {
  const cottageItems = AUTHORITATIVE_MARKET_CATALOGUE.filter(
    (item) =>
      item.scope !== "common_tree" &&
      // Sweets and market goods are keepsakes, not decorations.
      item.category !== "candy" &&
      item.category !== "market_goods",
  );

  it.each(cottageItems.map((item) => [item.id, item] as const))(
    "%s targets existing anchors that accept its category",
    (_id, item) => {
      expect(item.compatibleAnchorIds.length).toBeGreaterThan(0);
      for (const anchorId of item.compatibleAnchorIds) {
        expect(findCottageAnchor(anchorId), anchorId).toBeDefined();
        expect(
          canPlaceInAnchor(anchorId, item.category),
          `${item.category} in ${anchorId}`,
        ).toBe(true);
      }
    },
  );

  it.each(AUTHORITATIVE_MARKET_CATALOGUE.map((item) => [item.assetId]))(
    "%s follows the naming convention and has a sprite",
    (assetId) => {
      expect(assetId.startsWith(COTTAGE_MANIFEST.itemAssets.prefix)).toBe(true);
      const file = new URL(
        `../../../../web/src/assets/decorations/${decorationAssetFile(assetId)}`,
        import.meta.url,
      );
      expect(existsSync(file), file.pathname).toBe(true);
    },
  );
});
