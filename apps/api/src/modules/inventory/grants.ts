/** Where a purchased or earned item is recorded for its owner. */
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  assertZeroPurchasePoints,
  type OwnedItemGrant,
  type PlayerId,
} from "@frostbound/contracts";

export interface InventoryGrantSink {
  initialize?(): Promise<void>;
  refreshPlayer?(playerId: PlayerId): Promise<void>;
  grantPurchasedItem(
    playerId: PlayerId,
    grant: OwnedItemGrant,
    client?: PoolClient,
  ): Promise<void> | void;
  getOwnedItems(playerId: PlayerId): OwnedItemGrant[];
  /** Takes back a refunded item. */
  revoke?(playerId: PlayerId, sourcePurchaseId: string): void;
}

export class InMemoryInventoryGrantSink implements InventoryGrantSink {
  private readonly itemsByPlayer = new Map<PlayerId, OwnedItemGrant[]>();
  private readonly grantedPurchaseIds = new Set<string>();

  initialize(): Promise<void> {
    return Promise.resolve();
  }

  grantPurchasedItem(playerId: PlayerId, grant: OwnedItemGrant): void {
    assertZeroPurchasePoints(grant.leaderboardPointsAwarded);
    if (this.grantedPurchaseIds.has(grant.sourcePurchaseId)) {
      return;
    }
    this.grantedPurchaseIds.add(grant.sourcePurchaseId);
    const list = this.itemsByPlayer.get(playerId) ?? [];
    list.push({ ...grant });
    this.itemsByPlayer.set(playerId, list);
  }

  getOwnedItems(playerId: PlayerId): OwnedItemGrant[] {
    return (this.itemsByPlayer.get(playerId) ?? []).map((item) => ({
      ...item,
    }));
  }

  revoke(playerId: PlayerId, sourcePurchaseId: string): void {
    this.itemsByPlayer.set(
      playerId,
      (this.itemsByPlayer.get(playerId) ?? []).filter(
        (item) => item.sourcePurchaseId !== sourcePurchaseId,
      ),
    );
  }
}

export class PostgresInventoryGrantSink implements InventoryGrantSink {
  private readonly itemsByPlayer = new Map<PlayerId, OwnedItemGrant[]>();
  private readonly grantByPurchaseId = new Map<string, PlayerId>();

  constructor(private readonly pool: Pool) {}

  async initialize(): Promise<void> {
    const result = await this.pool.query<{
      player_id: string;
      item_id: string;
      quantity: number;
      source_purchase_id: string;
      granted_at: Date;
      leaderboard_points_awarded: number;
    }>(
      `SELECT player_id, item_id, quantity, source_purchase_id, granted_at,
              leaderboard_points_awarded
       FROM inventory_grants`,
    );
    this.itemsByPlayer.clear();
    this.grantByPurchaseId.clear();
    for (const row of result.rows) {
      const grant: OwnedItemGrant = {
        itemId: row.item_id,
        quantity: row.quantity,
        sourcePurchaseId: row.source_purchase_id,
        grantedAt: row.granted_at.toISOString(),
        leaderboardPointsAwarded: 0,
      };
      this.itemsByPlayer.set(row.player_id, [
        ...(this.itemsByPlayer.get(row.player_id) ?? []),
        grant,
      ]);
      this.grantByPurchaseId.set(row.source_purchase_id, row.player_id);
    }
  }

  async refreshPlayer(playerId: PlayerId): Promise<void> {
    const result = await this.pool.query<{
      item_id: string;
      quantity: number;
      source_purchase_id: string;
      granted_at: Date;
    }>(
      `SELECT item_id, quantity, source_purchase_id, granted_at
       FROM inventory_grants WHERE player_id = $1`,
      [playerId],
    );
    for (const grant of this.itemsByPlayer.get(playerId) ?? []) {
      this.grantByPurchaseId.delete(grant.sourcePurchaseId);
    }
    const grants = result.rows.map((row): OwnedItemGrant => ({
      itemId: row.item_id,
      quantity: row.quantity,
      sourcePurchaseId: row.source_purchase_id,
      grantedAt: row.granted_at.toISOString(),
      leaderboardPointsAwarded: 0,
    }));
    this.itemsByPlayer.set(playerId, grants);
    for (const grant of grants) {
      this.grantByPurchaseId.set(grant.sourcePurchaseId, playerId);
    }
  }

  async grantPurchasedItem(
    playerId: PlayerId,
    grant: OwnedItemGrant,
    transactionClient?: PoolClient,
  ): Promise<void> {
    assertZeroPurchasePoints(grant.leaderboardPointsAwarded);
    const persist = async (client: PoolClient) => {
      const inserted = await client.query(
        `INSERT INTO inventory_grants (
           id, player_id, item_id, quantity, source_purchase_id, granted_at,
           leaderboard_points_awarded
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (source_purchase_id) DO NOTHING
         RETURNING id`,
        [
          `grant_${randomUUID()}`,
          playerId,
          grant.itemId,
          grant.quantity,
          grant.sourcePurchaseId,
          grant.grantedAt,
          grant.leaderboardPointsAwarded,
        ],
      );
      if (inserted.rowCount === 0) {
        const existing = await client.query<{
          player_id: string;
          item_id: string;
          quantity: number;
          leaderboard_points_awarded: number;
        }>(
          `SELECT player_id, item_id, quantity, leaderboard_points_awarded
           FROM inventory_grants WHERE source_purchase_id = $1`,
          [grant.sourcePurchaseId],
        );
        const row = existing.rows[0];
        if (
          !row ||
          row.player_id !== playerId ||
          row.item_id !== grant.itemId ||
          row.quantity !== grant.quantity ||
          row.leaderboard_points_awarded !== 0
        ) {
          throw new Error(
            "Purchase inventory grant conflicts with stored data",
          );
        }
      }
    };

    if (transactionClient) {
      await persist(transactionClient);
    } else {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        await persist(client);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }

    if (
      !transactionClient &&
      !this.grantByPurchaseId.has(grant.sourcePurchaseId)
    ) {
      const items = this.itemsByPlayer.get(playerId) ?? [];
      items.push({ ...grant });
      this.itemsByPlayer.set(playerId, items);
      this.grantByPurchaseId.set(grant.sourcePurchaseId, playerId);
    }
  }

  getOwnedItems(playerId: PlayerId): OwnedItemGrant[] {
    return (this.itemsByPlayer.get(playerId) ?? []).map((grant) => ({
      ...grant,
    }));
  }
}
