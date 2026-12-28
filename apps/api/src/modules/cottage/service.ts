import { createHash } from "node:crypto";
import {
  COTTAGE_HOUSE_MODEL_ID,
  COTTAGE_MANIFEST,
  wardrobeItemByInventoryId,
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
import type { InventoryGrantSink } from "../inventory/grants.js";
import type { Pool } from "pg";
import type { PurchaseReceiptRecorder } from "../receipts/recorder.js";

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
    {
      playerId: PlayerId;
      itemId: ItemId;
      price: number;
      sourcePurchaseId: string;
      refunded?: boolean;
    }
  >();

  constructor(
    private readonly inventory: InventoryService,
    private readonly pool?: Pool,
    private readonly ledger?: ResourceLedgerService,
    private readonly grants: InventoryGrantSink = inventory.grants,
    /** Set when purchases get an on-chain receipt. Needs a database. */
    private readonly receipts?: PurchaseReceiptRecorder,
  ) {}

  /** The player's level, for items that open at a higher one. */
  levelOf: (playerId: PlayerId) => Promise<number> = async () => 1;

  get recordsReceipts(): boolean {
    return Boolean(this.pool && this.receipts);
  }

  /** The refund row and its receipt, or neither. True if newly inserted. */
  private async insertRefund(refund: {
    sourcePurchaseId: string;
    playerId: PlayerId;
    price: number;
    actorId: PlayerId;
    reason: string;
    now: Date;
  }): Promise<boolean> {
    const client = await this.pool!.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO purchase_refunds
           (source_purchase_id, player_id, amount, actor_id, reason, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (source_purchase_id) DO NOTHING`,
        [
          refund.sourcePurchaseId,
          refund.playerId,
          refund.price,
          refund.actorId,
          refund.reason,
          refund.now,
        ],
      );
      if (inserted.rowCount)
        await this.receipts?.refund(client, {
          sourcePurchaseId: refund.sourcePurchaseId,
          amount: refund.price,
          at: refund.now,
        });
      await client.query("COMMIT");
      return Boolean(inserted.rowCount);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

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
    if (
      (this.visitVisibilityByPlayer.get(playerId) ?? "private") !== "public"
    ) {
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

  /**
   * What each player has spent on settled purchases, less audited refunds.
   * Purchases are recorded in the same transaction as the debit, so a failed
   * or unfinished one is never counted.
   */
  async lifetimeSpending(): Promise<Map<PlayerId, number>> {
    const totals = new Map<PlayerId, number>();
    if (this.pool) {
      const { rows } = await this.pool.query<{
        player_id: string;
        spent: string;
      }>(
        `SELECT p.player_id, SUM(p.snowflake_price) AS spent
         FROM cottage_decoration_purchases p
         WHERE NOT EXISTS (
           SELECT 1 FROM purchase_refunds r
           WHERE r.source_purchase_id = p.source_purchase_id
         )
         GROUP BY p.player_id`,
      );
      for (const row of rows) totals.set(row.player_id, Number(row.spent));
      return totals;
    }
    for (const entry of this.memoryPurchases.values())
      if (!entry.refunded)
        totals.set(
          entry.playerId,
          (totals.get(entry.playerId) ?? 0) + entry.price,
        );
    return totals;
  }

  /** A player's settled purchases, for staff deciding on a refund. */
  async listPurchases(playerId: PlayerId) {
    if (this.pool) {
      const { rows } = await this.pool.query<{
        source_purchase_id: string;
        item_id: string;
        snowflake_price: number;
        refunded: boolean;
      }>(
        `SELECT p.source_purchase_id, p.item_id, p.snowflake_price,
                r.source_purchase_id IS NOT NULL AS refunded
         FROM cottage_decoration_purchases p
         LEFT JOIN purchase_refunds r USING (source_purchase_id)
         WHERE p.player_id = $1
         ORDER BY p.created_at`,
        [playerId],
      );
      return rows.map((row) => ({
        sourcePurchaseId: row.source_purchase_id,
        itemId: row.item_id,
        price: row.snowflake_price,
        refunded: row.refunded,
      }));
    }
    return [...this.memoryPurchases.values()]
      .filter((e) => e.playerId === playerId)
      .map((e) => ({
        sourcePurchaseId: e.sourcePurchaseId,
        itemId: e.itemId,
        price: e.price,
        refunded: Boolean(e.refunded),
      }));
  }

  /** A refunded item comes down wherever it was placed. */
  private async unplace(playerId: PlayerId, itemId: ItemId, now: Date) {
    const { anchors } = this.getConfiguration(playerId);
    for (const [anchorId, placed] of Object.entries(anchors))
      if (placed === itemId)
        await this.setAnchor(playerId, anchorId, null, now);
  }

  /**
   * The refund policy: staff only, once per purchase, with a written reason.
   * The Snowflakes go back, the item is taken back, and the purchase stops
   * counting towards the player's level.
   */
  async refundPurchase(input: {
    playerId: PlayerId;
    sourcePurchaseId: string;
    actorId: PlayerId;
    reason: string;
    now?: Date;
  }): Promise<{ refunded: number }> {
    const { playerId, sourcePurchaseId, actorId, reason } = input;
    const now = input.now ?? new Date();
    const missing = () =>
      new ApiRouteError(404, "PURCHASE_NOT_FOUND", "No such purchase");
    const already = () =>
      new ApiRouteError(409, "ALREADY_REFUNDED", "Already refunded");
    const credit = async (price: number) => {
      // Keyed by the purchase, so a retry can never pay twice.
      await this.ledger!.credit({
        playerId,
        grants: [{ resource: "snowflakes", quantity: price }],
        sourceType: "purchase_refund",
        sourceId: sourcePurchaseId,
        reason: `Refund: ${reason}`,
        idempotencyKey: `refund:${sourcePurchaseId}`,
        timestamp: now.toISOString(),
      });
    };
    if (!this.ledger) throw missing();
    if (this.pool) {
      const found = await this.pool.query<{
        snowflake_price: number;
        item_id: string;
      }>(
        `SELECT snowflake_price, item_id FROM cottage_decoration_purchases
         WHERE player_id = $1 AND source_purchase_id = $2`,
        [playerId, sourcePurchaseId],
      );
      if (!found.rows[0]) throw missing();
      const price = found.rows[0].snowflake_price;
      const inserted = await this.insertRefund({
        sourcePurchaseId,
        playerId,
        price,
        actorId,
        reason,
        now,
      });
      // Both steps below are safe to repeat if an earlier attempt stopped.
      await credit(price);
      await this.pool.query(
        `DELETE FROM inventory_grants
         WHERE player_id = $1 AND source_purchase_id = $2`,
        [playerId, sourcePurchaseId],
      );
      await this.grants.refreshPlayer?.(playerId);
      await this.unplace(playerId, found.rows[0].item_id, now);
      if (!inserted) throw already();
      return { refunded: price };
    }
    const entry = [...this.memoryPurchases.values()].find(
      (e) => e.playerId === playerId && e.sourcePurchaseId === sourcePurchaseId,
    );
    if (!entry) throw missing();
    if (entry.refunded) throw already();
    entry.refunded = true;
    await credit(entry.price);
    this.grants.revoke?.(playerId, sourcePurchaseId);
    await this.unplace(playerId, entry.itemId, now);
    return { refunded: entry.price };
  }

  /** The server's own price and balance for what is about to be bought. */
  quote(playerId: PlayerId, itemIds: readonly ItemId[]) {
    const catalogue = this.inventory.listCatalogue();
    const items = itemIds.map((id) => {
      const clothing = wardrobeItemByInventoryId(id);
      const listed = catalogue.find((c) => c.id === id);
      const price = clothing?.price ?? listed?.snowflakePrice;
      if (price === undefined || (!clothing && !listed?.available))
        throw new ApiRouteError(404, "ITEM_NOT_FOUND", "Item unavailable");
      return { id, name: clothing?.name ?? listed!.name, price };
    });
    const total = items.reduce((sum, item) => sum + item.price, 0);
    const balance = this.ledger?.getBalanceOf(playerId, "snowflakes") ?? 0;
    return { items, total, balance, remaining: balance - total };
  }

  async purchaseDecoration(
    playerId: PlayerId,
    itemId: ItemId,
    idempotencyKey: string,
    now: Date = new Date(),
    /** The price the player confirmed; refused if it has since changed. */
    shownPrice?: number,
  ): Promise<CottageDecorationPurchaseResult> {
    if (!this.ledger) {
      throw new ApiRouteError(
        503,
        "COTTAGE_PURCHASE_UNAVAILABLE",
        "Cottage purchases are not configured",
      );
    }
    // Cottage and shop stock, or a priced piece of clothing.
    const clothing = wardrobeItemByInventoryId(itemId);
    const item = clothing
      ? {
          name: clothing.name,
          available: true,
          snowflakePrice: clothing.price,
          compatibleAnchorIds: [] as string[],
          category: "market_goods" as const,
        }
      : this.inventory
          .listCatalogue()
          .find((candidate) => candidate.id === itemId);
    const price = item?.snowflakePrice;
    const needed =
      item && "requiredLevel" in item ? Number(item.requiredLevel) : 0;
    if (needed > 1 && (await this.levelOf(playerId)) < needed) {
      throw new ApiRouteError(
        403,
        "LEVEL_TOO_LOW",
        `Reach level ${needed} to buy this`,
      );
    }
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
      // Keepsakes (sweets, woollens) have no cottage slot; others need a real one.
      (item.compatibleAnchorIds.length > 0 &&
        !item.compatibleAnchorIds.some((anchorId) =>
          COTTAGE_MANIFEST.anchors.some(
            (anchor) =>
              anchor.id === anchorId &&
              canPlaceInAnchor(anchorId, item.category),
          ),
        ))
    ) {
      throw new Error(`Catalogue item ${itemId} has invalid cottage pricing`);
    }

    if (shownPrice !== undefined && shownPrice !== price)
      throw new ApiRouteError(
        409,
        "PRICE_CHANGED",
        "The price changed. Please check it and confirm again.",
      );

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

    // One of each: a second purchase would only take money for nothing.
    const alreadyOwned = () =>
      new ApiRouteError(409, "ALREADY_OWNED", "You already own this item");
    if (
      this.grants
        .getOwnedItems(playerId)
        .some((grant) => grant.itemId === itemId)
    )
      throw alreadyOwned();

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
        // Checked again while the debit holds the player's lock, so two
        // requests at once cannot both buy it.
        if (
          client
            ? (
                await client.query(
                  `SELECT 1 FROM inventory_grants
                   WHERE player_id = $1 AND item_id = $2
                     AND source_purchase_id <> $3`,
                  [playerId, itemId, sourcePurchaseId],
                )
              ).rows.length > 0
            : this.grants
                .getOwnedItems(playerId)
                .some(
                  (grant) =>
                    grant.itemId === itemId &&
                    grant.sourcePurchaseId !== sourcePurchaseId,
                )
        )
          throw alreadyOwned();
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
            [playerId, idempotencyKey, itemId, price, sourcePurchaseId, now],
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
          await this.receipts?.purchase(client, {
            playerId,
            itemId,
            price,
            sourcePurchaseId,
            at: now,
          });
        } else {
          this.memoryPurchases.set(operationKey, {
            playerId,
            itemId,
            price,
            sourcePurchaseId,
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
      if (!row || row.item_id !== itemId || row.snowflake_price !== price) {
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
