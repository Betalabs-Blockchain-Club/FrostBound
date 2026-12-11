import { createHash } from "node:crypto";
import {
  COTTAGE_HOUSE_MODEL_ID,
  COTTAGE_MANIFEST,
  canPlaceInAnchor,
  type CottageConfiguration,
  type CottageDecorationPurchaseResult,
  type CottageVisitVisibility,
  type ItemId,
  type PlayerId,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { InventoryService } from "../inventory/service.js";
import type { ResourceLedgerService } from "../activities/ledger.js";
import type { InventoryGrantSink } from "../purchases/service.js";
import type { Pool } from "pg";

export function getCottageId(playerId: PlayerId): string {
  const digest = createHash("md5").update(playerId).digest("hex");
  return `cottage_${digest}`;
}

export class CottageService {
  private readonly configurations = new Map<
    PlayerId,
    Record<string, ItemId | null>
  >();
  private readonly updatedAtByPlayer = new Map<PlayerId, string>();
  private readonly cottageIds = new Map<PlayerId, string>();
  private readonly visitVisibilityByPlayer = new Map<
    PlayerId,
    CottageVisitVisibility
  >();
  private readonly memoryPurchases = new Map<
    string,
    { itemId: ItemId }
  >();

  constructor(
    private readonly inventory: InventoryService,
    private readonly pool?: Pool,
    private readonly ledger?: ResourceLedgerService,
    private readonly grants: InventoryGrantSink = inventory.grants,
  ) {}

  async initialize(): Promise<void> {
    if (!this.pool) return;
    const result = await this.pool.query<{
      player_id: string;
      cottage_id: string;
      visit_visibility: CottageVisitVisibility;
      anchors: Record<string, ItemId | null>;
      updated_at: Date;
    }>(
      `SELECT player_id, cottage_id, visit_visibility, anchors, updated_at
       FROM cottage_configurations`,
    );
    this.configurations.clear();
    this.updatedAtByPlayer.clear();
    this.cottageIds.clear();
    this.visitVisibilityByPlayer.clear();
    for (const row of result.rows) {
      this.configurations.set(row.player_id, row.anchors);
      this.updatedAtByPlayer.set(row.player_id, row.updated_at.toISOString());
      this.cottageIds.set(row.player_id, row.cottage_id);
      this.visitVisibilityByPlayer.set(row.player_id, row.visit_visibility);
    }
  }

  getConfiguration(playerId: PlayerId): CottageConfiguration {
    const configuration = this.getPlayerConfiguration(playerId);
    return {
      cottageVersion: COTTAGE_MANIFEST.cottageVersion,
      cottageId: this.cottageIds.get(playerId) ?? getCottageId(playerId),
      houseModelId: COTTAGE_HOUSE_MODEL_ID,
      visitVisibility: this.visitVisibilityByPlayer.get(playerId) ?? "private",
      anchors: { ...configuration },
      updatedAt: this.updatedAtByPlayer.get(playerId) ?? null,
    };
  }

  getVisitConfiguration(playerId: PlayerId): CottageConfiguration {
    if ((this.visitVisibilityByPlayer.get(playerId) ?? "private") !== "public") {
      throw new ApiRouteError(404, "COTTAGE_NOT_FOUND", "Cottage not found");
    }
    return this.getConfiguration(playerId);
  }

  async setAnchor(
    playerId: PlayerId,
    anchorId: string,
    itemId: string | null,
    now: Date = new Date(),
  ): Promise<CottageConfiguration> {
    let ownedQuantity = 0;
    const anchor = COTTAGE_MANIFEST.anchors.find(
      (candidate) => candidate.id === anchorId,
    );
    if (!anchor)
      throw new ApiRouteError(400, "INVALID_ANCHOR", "Unknown cottage anchor");

    if (itemId !== null) {
      const item = this.inventory
        .listCatalogue()
        .find((candidate) => candidate.id === itemId);
      if (!item)
        throw new ApiRouteError(
          400,
          "ITEM_NOT_FOUND",
          "Unknown catalogue item",
        );
      if (
        !item.compatibleAnchorIds.includes(anchorId) ||
        !canPlaceInAnchor(anchorId, item.category)
      ) {
        throw new ApiRouteError(
          400,
          "INCOMPATIBLE_ITEM",
          "This item cannot be placed in that cottage slot",
        );
      }

      if (!this.pool) {
        const owned = this.inventory
          .getInventory(playerId)
          .ownedItems.find((candidate) => candidate.itemId === itemId);
        if (!owned || owned.quantity < 1)
          throw new ApiRouteError(
            403,
            "ITEM_NOT_OWNED",
            "Only decorations in your inventory can be placed",
          );
        ownedQuantity = owned.quantity;

        const configuration = this.getPlayerConfiguration(playerId);
        const placedElsewhere = Object.entries(configuration).filter(
          ([existingAnchorId, existingItemId]) =>
            existingAnchorId !== anchorId && existingItemId === itemId,
        ).length;
        if (placedElsewhere >= owned.quantity)
          throw new ApiRouteError(
            409,
            "ITEM_ALREADY_PLACED",
            "You do not have another copy of this item available",
          );
      }
    }

    const configuration = { ...this.getPlayerConfiguration(playerId) };
    configuration[anchorId] = itemId;
    const updatedAt = now.toISOString();
    if (this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          `cottage:${playerId}`,
        ]);
        const existing = await client.query<{
          anchors: Record<string, ItemId | null>;
        }>(
          `SELECT anchors FROM cottage_configurations
           WHERE player_id = $1 FOR UPDATE`,
          [playerId],
        );
        const current = existing.rows[0]
          ? {
              ...Object.fromEntries(
                COTTAGE_MANIFEST.anchors.map((candidate) => [
                  candidate.id,
                  null,
                ]),
              ),
              ...existing.rows[0].anchors,
            }
          : Object.fromEntries(
              COTTAGE_MANIFEST.anchors.map((candidate) => [candidate.id, null]),
            );
        if (itemId !== null) {
          const owned = await client.query<{ quantity: string }>(
            `SELECT COALESCE(SUM(quantity), 0)::text AS quantity
             FROM inventory_grants WHERE player_id = $1 AND item_id = $2`,
            [playerId, itemId],
          );
          ownedQuantity = Number(owned.rows[0]?.quantity ?? 0);
          if (ownedQuantity < 1) {
            throw new ApiRouteError(
              403,
              "ITEM_NOT_OWNED",
              "Only decorations in your inventory can be placed",
            );
          }
          const placedElsewhere = Object.entries(current).filter(
            ([existingAnchorId, existingItemId]) =>
              existingAnchorId !== anchorId && existingItemId === itemId,
          ).length;
          if (placedElsewhere >= ownedQuantity) {
            throw new ApiRouteError(
              409,
              "ITEM_ALREADY_PLACED",
              "You do not have another copy of this item available",
            );
          }
        }
        const next = { ...current, [anchorId]: itemId };
        await client.query(
          `INSERT INTO cottage_configurations (
             player_id, cottage_id, visit_visibility, anchors, updated_at
           )
           VALUES ($1, $2, $3, $4::jsonb, $5)
           ON CONFLICT (player_id) DO UPDATE
           SET anchors = EXCLUDED.anchors, updated_at = EXCLUDED.updated_at`,
          [
            playerId,
            this.cottageIds.get(playerId) ?? getCottageId(playerId),
            this.visitVisibilityByPlayer.get(playerId) ?? "private",
            JSON.stringify(next),
            updatedAt,
          ],
        );
        await client.query("COMMIT");
        Object.assign(configuration, next);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
    this.configurations.set(playerId, configuration);
    this.updatedAtByPlayer.set(playerId, updatedAt);
    this.cottageIds.set(
      playerId,
      this.cottageIds.get(playerId) ?? getCottageId(playerId),
    );
    return this.getConfiguration(playerId);
  }

  async setVisitVisibility(
    playerId: PlayerId,
    visibility: CottageVisitVisibility,
    now: Date = new Date(),
  ): Promise<CottageConfiguration> {
    const updatedAt = now.toISOString();
    const anchors = this.getPlayerConfiguration(playerId);
    const cottageId = this.cottageIds.get(playerId) ?? getCottageId(playerId);
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO cottage_configurations (
           player_id, cottage_id, visit_visibility, anchors, updated_at
         ) VALUES ($1, $2, $3, $4::jsonb, $5)
         ON CONFLICT (player_id) DO UPDATE
         SET visit_visibility = EXCLUDED.visit_visibility,
             updated_at = EXCLUDED.updated_at`,
        [playerId, cottageId, visibility, JSON.stringify(anchors), updatedAt],
      );
    }
    this.cottageIds.set(playerId, cottageId);
    this.visitVisibilityByPlayer.set(playerId, visibility);
    this.updatedAtByPlayer.set(playerId, updatedAt);
    return this.getConfiguration(playerId);
  }

  async purchaseDecoration(
    playerId: PlayerId,
    itemId: ItemId,
    idempotencyKey: string,
    now: Date = new Date(),
  ): Promise<CottageDecorationPurchaseResult> {
    if (!this.ledger) {
      throw new ApiRouteError(
        503,
        "COTTAGE_PURCHASE_UNAVAILABLE",
        "Cottage purchases are not configured",
      );
    }
    const item = this.inventory
      .listCatalogue()
      .find((candidate) => candidate.id === itemId);
    const price = item?.snowflakePrice;
    if (!item || !item.available || price === undefined) {
      throw new ApiRouteError(
        404,
        "ITEM_NOT_FOUND",
        "This cottage decoration is unavailable",
      );
    }
    if (
      !Number.isSafeInteger(price) ||
      price <= 0 ||
      !item.compatibleAnchorIds.some((anchorId) =>
        COTTAGE_MANIFEST.anchors.some(
          (anchor) =>
            anchor.id === anchorId &&
            canPlaceInAnchor(anchorId, item.category),
        ),
      )
    ) {
      throw new Error(`Catalogue item ${itemId} has invalid cottage pricing`);
    }

    const operationKey = `${playerId}:${idempotencyKey}`;
    if (this.pool) {
      const previous = await this.pool.query<{ item_id: string }>(
        `SELECT item_id FROM cottage_decoration_purchases
         WHERE player_id = $1 AND idempotency_key = $2`,
        [playerId, idempotencyKey],
      );
      if (previous.rows[0]) {
        if (previous.rows[0].item_id !== itemId) {
          throw new ApiRouteError(
            409,
            "IDEMPOTENCY_KEY_REUSED",
            "This purchase key was already used for a different item",
          );
        }
        return {
          itemId,
          snowflakesBalance: this.ledger.getBalanceOf(playerId, "snowflakes"),
        };
      }
    } else {
      const previous = this.memoryPurchases.get(operationKey);
      if (previous) {
        if (previous.itemId !== itemId) {
          throw new ApiRouteError(
            409,
            "IDEMPOTENCY_KEY_REUSED",
            "This purchase key was already used for a different item",
          );
        }
        return {
          itemId,
          snowflakesBalance: this.ledger.getBalanceOf(playerId, "snowflakes"),
        };
      }
    }

    const sourcePurchaseId = `cottage_decoration_${createHash("md5")
      .update(operationKey)
      .digest("hex")}`;
    await this.ledger.debitWithTransaction(
      {
        playerId,
        grants: [{ resource: "snowflakes", quantity: price }],
        sourceType: "cottage_purchase",
        sourceId: sourcePurchaseId,
        reason: `Purchased cottage decoration: ${item.name}`,
        idempotencyKey: `cottage-decoration:${idempotencyKey}`,
        timestamp: now.toISOString(),
      },
      async (client) => {
        if (!client) {
          const previous = this.memoryPurchases.get(operationKey);
          if (previous && previous.itemId !== itemId) {
            throw new ApiRouteError(
              409,
              "IDEMPOTENCY_KEY_REUSED",
              "This purchase key was already used for a different item",
            );
          }
        }
        await this.grants.grantPurchasedItem(
          playerId,
          {
            itemId,
            quantity: 1,
            sourcePurchaseId,
            grantedAt: now.toISOString(),
            leaderboardPointsAwarded: 0,
          },
          client,
        );
        if (client) {
          await client.query(
            `INSERT INTO cottage_decoration_purchases (
               player_id, idempotency_key, item_id, snowflake_price,
               source_purchase_id, created_at
             ) VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (player_id, idempotency_key) DO NOTHING`,
            [
              playerId,
              idempotencyKey,
              itemId,
              price,
              sourcePurchaseId,
              now,
            ],
          );
          const persisted = await client.query<{
            item_id: string;
            snowflake_price: number;
            source_purchase_id: string;
          }>(
            `SELECT item_id, snowflake_price, source_purchase_id
             FROM cottage_decoration_purchases
             WHERE player_id = $1 AND idempotency_key = $2`,
            [playerId, idempotencyKey],
          );
          const row = persisted.rows[0];
          if (
            !row ||
            row.item_id !== itemId ||
            row.snowflake_price !== price ||
            row.source_purchase_id !== sourcePurchaseId
          ) {
            throw new ApiRouteError(
              409,
              "IDEMPOTENCY_KEY_REUSED",
              "This purchase key was already used for a different item",
            );
          }
        } else {
          this.memoryPurchases.set(operationKey, {
            itemId,
          });
        }
      },
    );

    if (this.pool) {
      const persisted = await this.pool.query<{
        item_id: string;
        snowflake_price: number;
      }>(
        `SELECT item_id, snowflake_price
         FROM cottage_decoration_purchases
         WHERE player_id = $1 AND idempotency_key = $2`,
        [playerId, idempotencyKey],
      );
      const row = persisted.rows[0];
      if (
        !row ||
        row.item_id !== itemId ||
        row.snowflake_price !== price
      ) {
        throw new ApiRouteError(
          409,
          "IDEMPOTENCY_KEY_REUSED",
          "This purchase key was already used for a different item",
        );
      }
    }

    await this.grants.refreshPlayer?.(playerId);
    return {
      itemId,
      snowflakesBalance: this.ledger.getBalanceOf(playerId, "snowflakes"),
    };
  }

  private getPlayerConfiguration(
    playerId: PlayerId,
  ): Record<string, ItemId | null> {
    let configuration = this.configurations.get(playerId);
    if (!configuration) {
      configuration = Object.fromEntries(
        COTTAGE_MANIFEST.anchors.map((anchor) => [anchor.id, null]),
      );
      this.configurations.set(playerId, configuration);
    }
    return configuration;
  }
}
