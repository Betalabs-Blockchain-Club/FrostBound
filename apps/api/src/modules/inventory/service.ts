import type {
  ItemCatalogueEntry,
  PlayerId,
  PlayerInventory,
} from "@frostbound/contracts";
import type { InventoryGrantSink } from "../inventory/grants.js";
import type { MarketService } from "../market/service.js";

export class InventoryService {
  constructor(
    readonly grants: InventoryGrantSink,
    private readonly market: MarketService,
  ) {}

  listCatalogue(): ItemCatalogueEntry[] {
    return this.market.listCatalogue().items.map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      category: item.category,
      assetId: item.assetId,
      compatibleAnchorIds: [...item.compatibleAnchorIds],
      available: item.enabled,
      acquisition: "market",
      snowflakePrice: item.snowflakePrice,
      ...(item.requiredLevel ? { requiredLevel: item.requiredLevel } : {}),
      ...(item.modelAssetId ? { modelAssetId: item.modelAssetId } : {}),
    }));
  }

  /** Re-reads what the player owns, where it is stored in a database. */
  async refresh(playerId: PlayerId): Promise<void> {
    await this.grants.refreshPlayer?.(playerId);
  }

  getInventory(playerId: PlayerId): PlayerInventory {
    const quantities = new Map<string, number>();
    for (const grant of this.grants.getOwnedItems(playerId)) {
      quantities.set(
        grant.itemId,
        (quantities.get(grant.itemId) ?? 0) + grant.quantity,
      );
    }

    const catalogue = new Map(
      this.listCatalogue().map((item) => [item.id, item]),
    );
    return {
      ownedItems: [...quantities].map(([itemId, quantity]) => ({
        itemId,
        quantity,
        compatibleAnchorIds: [
          ...(catalogue.get(itemId)?.compatibleAnchorIds ?? []),
        ],
      })),
    };
  }
}
