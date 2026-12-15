import { describe, expect, it } from "vitest";
import { MarketService } from "./service.js";

describe("MarketService — catalogue and pricing", () => {
  it("exposes server-authoritative catalogue with integer wei prices and 0 leaderboard points", () => {
    const market = new MarketService();
    const catalogue = market.listCatalogue();

    expect(catalogue.snowflakeRateWei).toBe("5000000000000000");
    expect(catalogue.items.length).toBeGreaterThanOrEqual(6);
    for (const item of catalogue.items) {
      expect(item.leaderboardPoints).toBe(0);
      expect(/^\d+$/.test(item.priceWei)).toBe(true);
    }
  });
});
