import { describe, expect, it } from "vitest";
import { AUTHORITATIVE_MARKET_CATALOGUE } from "../market/catalogue.js";
import { MarketService } from "../market/service.js";
import { InMemoryInventoryGrantSink } from "../purchases/service.js";
import { WalletService } from "../wallet/service.js";
import { InventoryService } from "./service.js";

describe("InventoryService", () => {
  it("reuses stable market IDs and exposes compatibility and availability", () => {
    const disabledItem = {
      ...AUTHORITATIVE_MARKET_CATALOGUE[0]!,
      enabled: false,
    };
    const service = new InventoryService(
      new InMemoryInventoryGrantSink(),
      new MarketService(new WalletService(), { catalogue: [disabledItem] }),
    );

    expect(service.listCatalogue()).toEqual([
      expect.objectContaining({
        id: "snowflake_ornament",
        category: "ornament",
        compatibleAnchorIds: ["cottage_window_left", "cottage_door_wreath"],
        available: false,
        acquisition: "market",
      }),
    ]);
  });
});
