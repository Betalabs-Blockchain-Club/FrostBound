import { randomUUID } from "node:crypto";
import {
  isValidResourceType,
  RESOURCE_TYPES,
  RETIRED_RESOURCE_TYPES,
  type LedgerSourceType,
  type PlayerId,
  type ResourceBalance,
  type ResourceLedgerEntry,
  type ResourceType,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { Pool, PoolClient } from "pg";

export interface LedgerMutationInput {
  playerId: PlayerId;
  grants: readonly ResourceBalance[];
  sourceType: LedgerSourceType;
  sourceId: string;
  reason: string;
  idempotencyKey: string;
  timestamp: string;
}

export type DebitTransactionAction = (
  client: PoolClient | undefined,
  entries: ResourceLedgerEntry[],
) => Promise<void>;

export class ResourceLedgerService {
  private readonly entries: ResourceLedgerEntry[] = [];
  private readonly balancesByPlayer = new Map<
    PlayerId,
    Map<ResourceType, number>
  >();
  private readonly idempotencyIndex = new Map<string, ResourceLedgerEntry[]>();
  private readonly locks = new Map<PlayerId, Promise<unknown>>();

  constructor(private readonly pool?: Pool) {}

  async initialize(): Promise<void> {
    if (!this.pool) return;

    const [balances, entries, operations] = await Promise.all([
      this.pool.query<{
        player_id: string;
        resource: string;
        quantity: string;
      }>("SELECT player_id, resource, quantity FROM player_balances"),
      this.pool.query<{
        id: string;
        player_id: string;
        resource: string;
        delta: string;
        balance_after: string;
        source_type: string;
        source_id: string;
        reason: string;
        idempotency_key: string;
        created_at: Date;
      }>(
        `SELECT id, player_id, resource, delta, balance_after, source_type,
                source_id, reason, idempotency_key, created_at
         FROM resource_ledger_entries ORDER BY sequence`,
      ),
      this.pool.query<{
        player_id: string;
        operation: "credit" | "debit";
        idempotency_key: string;
        entry_ids: string[];
      }>(
        "SELECT player_id, operation, idempotency_key, entry_ids FROM resource_operations",
      ),
    ]);

    for (const balance of balances.rows) {
      if (!isValidResourceType(balance.resource)) {
        const retired = (RETIRED_RESOURCE_TYPES as readonly string[]).includes(
          balance.resource,
        );
        throw new Error(
          `Unknown persisted resource type: ${balance.resource}` +
            (retired
              ? " (a retired currency: run `npm run db:migrate --workspace @frostbound/api`)"
              : ""),
        );
      }
      this.getOrCreateWallet(balance.player_id).set(
        balance.resource,
        Number(balance.quantity),
      );
    }

    const entryById = new Map<string, ResourceLedgerEntry>();
    for (const row of entries.rows) {
      const entry: ResourceLedgerEntry = {
        id: row.id,
        playerId: row.player_id,
        resource: row.resource as ResourceType,
        delta: Number(row.delta),
        balanceAfter: Number(row.balance_after),
        sourceType: row.source_type as LedgerSourceType,
        sourceId: row.source_id,
        reason: row.reason,
        idempotencyKey: row.idempotency_key,
        createdAt: row.created_at.toISOString(),
      };
      this.entries.push(entry);
      entryById.set(entry.id, entry);
    }

    for (const operation of operations.rows) {
      const key = `${operation.operation}:${operation.player_id}:${operation.idempotency_key}`;
      const result = operation.entry_ids
        .map((id) => entryById.get(id))
        .filter((entry): entry is ResourceLedgerEntry => Boolean(entry));
      this.idempotencyIndex.set(key, result);
    }
  }

  /** Serializes mutations per player so cap and balance checks are race-free. */
  async withPlayerLock<T>(
    playerId: PlayerId,
    fn: () => Promise<T> | T,
  ): Promise<T> {
    const previous = this.locks.get(playerId) ?? Promise.resolve();
    const next = previous.then(
      () => fn(),
      () => fn(),
    );
    const tail = next.catch(() => undefined);
    this.locks.set(playerId, tail);
    try {
      return await next;
    } finally {
      if (this.locks.get(playerId) === tail) {
        this.locks.delete(playerId);
      }
    }
  }

  private getOrCreateWallet(playerId: PlayerId): Map<ResourceType, number> {
    let map = this.balancesByPlayer.get(playerId);
    if (!map) {
      map = new Map<ResourceType, number>();
      this.balancesByPlayer.set(playerId, map);
    }
    return map;
  }

  getBalances(playerId: PlayerId): ResourceBalance[] {
    const map = this.balancesByPlayer.get(playerId);
    return RESOURCE_TYPES.map((resource) => ({
      resource,
      quantity: map?.get(resource) ?? 0,
    })).filter((item) => item.quantity > 0);
  }

  getBalanceOf(playerId: PlayerId, resource: ResourceType): number {
    return this.balancesByPlayer.get(playerId)?.get(resource) ?? 0;
  }

  getLedgerEntries(
    playerId: PlayerId,
    limit = 50,
    cursor?: string,
  ): { items: ResourceLedgerEntry[]; nextCursor: string | null } {
    const playerEntries = this.entries
      .filter((entry) => entry.playerId === playerId)
      .slice()
      .reverse();

    const startIndex = cursor ? Math.max(0, Number(cursor) || 0) : 0;
    const boundedLimit = Math.min(Math.max(1, limit), 100);
    const items = playerEntries.slice(startIndex, startIndex + boundedLimit);
    const nextIndex = startIndex + items.length;
    const nextCursor =
      nextIndex < playerEntries.length ? String(nextIndex) : null;
    return { items, nextCursor };
  }

  /**
   * What each player has spent in Snowflakes, over their whole history: every
   * debit they made, less what was refunded to them. Corrections by staff are
   * not spending, and earning never counts. This is what levels are built on.
   */
  lifetimeSnowflakeSpending(): Map<PlayerId, number> {
    const totals = new Map<PlayerId, number>();
    for (const entry of this.entries) {
      if (entry.resource !== "snowflakes") continue;
      let spent = 0;
      if (entry.delta < 0 && entry.sourceType !== "admin_adjustment")
        spent = -entry.delta;
      else if (entry.delta > 0 && entry.sourceType === "purchase_refund")
        spent = -entry.delta;
      if (spent !== 0)
        totals.set(
          entry.playerId as PlayerId,
          (totals.get(entry.playerId as PlayerId) ?? 0) + spent,
        );
    }
    for (const [playerId, total] of totals)
      if (total <= 0) totals.delete(playerId);
    return totals;
  }

  /** Snowflakes each player has given to the village tree (never refunded). */
  treeDonations(): Map<PlayerId, number> {
    const totals = new Map<PlayerId, number>();
    for (const entry of this.entries) {
      if (
        entry.resource !== "snowflakes" ||
        entry.sourceType !== "tree_spend" ||
        entry.delta >= 0
      )
        continue;
      const id = entry.playerId as PlayerId;
      totals.set(id, (totals.get(id) ?? 0) - entry.delta);
    }
    return totals;
  }

  async credit(input: LedgerMutationInput): Promise<ResourceLedgerEntry[]> {
    if (this.pool) return this.mutatePersisted("credit", input);

    const dedupeKey = `credit:${input.playerId}:${input.idempotencyKey}`;
    const existing = this.idempotencyIndex.get(dedupeKey);
    if (existing) {
      return existing;
    }

    const wallet = this.getOrCreateWallet(input.playerId);
    const created: ResourceLedgerEntry[] = [];

    for (const grant of input.grants) {
      if (!isValidResourceType(grant.resource)) {
        throw new ApiRouteError(
          400,
          "INVALID_RESOURCE",
          `Unknown resource type: ${grant.resource}`,
        );
      }
      if (!Number.isInteger(grant.quantity) || grant.quantity <= 0) {
        throw new ApiRouteError(
          400,
          "INVALID_QUANTITY",
          "Credit quantity must be a positive integer",
        );
      }
      const nextBalance = (wallet.get(grant.resource) ?? 0) + grant.quantity;
      wallet.set(grant.resource, nextBalance);

      const entry: ResourceLedgerEntry = {
        id: `led_${randomUUID()}`,
        playerId: input.playerId,
        resource: grant.resource,
        delta: grant.quantity,
        balanceAfter: nextBalance,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
        createdAt: input.timestamp,
      };
      this.entries.push(entry);
      created.push(entry);
    }

    this.idempotencyIndex.set(dedupeKey, created);
    return created;
  }

  async debit(input: LedgerMutationInput): Promise<ResourceLedgerEntry[]> {
    if (this.pool) return this.mutatePersisted("debit", input);

    const dedupeKey = `debit:${input.playerId}:${input.idempotencyKey}`;
    const existing = this.idempotencyIndex.get(dedupeKey);
    if (existing) {
      return existing;
    }

    const wallet = this.getOrCreateWallet(input.playerId);
    const pendingTotals = new Map<ResourceType, number>();
    for (const spend of input.grants) {
      if (!isValidResourceType(spend.resource)) {
        throw new ApiRouteError(
          400,
          "INVALID_RESOURCE",
          `Unknown resource type: ${spend.resource}`,
        );
      }
      if (!Number.isInteger(spend.quantity) || spend.quantity <= 0) {
        throw new ApiRouteError(
          400,
          "INVALID_QUANTITY",
          "Debit quantity must be a positive integer",
        );
      }
      pendingTotals.set(
        spend.resource,
        (pendingTotals.get(spend.resource) ?? 0) + spend.quantity,
      );
    }

    for (const [resource, needed] of pendingTotals.entries()) {
      const current = wallet.get(resource) ?? 0;
      if (current < needed) {
        throw new ApiRouteError(
          409,
          "INSUFFICIENT_RESOURCES",
          `Insufficient ${resource}: required ${needed}, available ${current}`,
        );
      }
    }

    const created: ResourceLedgerEntry[] = [];
    for (const spend of input.grants) {
      const resource = spend.resource as ResourceType;
      const nextBalance = (wallet.get(resource) ?? 0) - spend.quantity;
      wallet.set(resource, nextBalance);

      const entry: ResourceLedgerEntry = {
        id: `led_${randomUUID()}`,
        playerId: input.playerId,
        resource,
        delta: -spend.quantity,
        balanceAfter: nextBalance,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
        createdAt: input.timestamp,
      };
      this.entries.push(entry);
      created.push(entry);
    }

    this.idempotencyIndex.set(dedupeKey, created);
    return created;
  }

  async debitWithTransaction(
    input: LedgerMutationInput,
    action: DebitTransactionAction,
  ): Promise<ResourceLedgerEntry[]> {
    if (this.pool) return this.mutatePersisted("debit", input, action);

    return this.withPlayerLock(input.playerId, async () => {
      const previousWallet = this.balancesByPlayer.get(input.playerId);
      const walletSnapshot = previousWallet
        ? new Map(previousWallet)
        : undefined;
      const previousEntryIds = new Set(this.entries.map((entry) => entry.id));
      const dedupeKey = `debit:${input.playerId}:${input.idempotencyKey}`;
      const previousOperation = this.idempotencyIndex.get(dedupeKey);
      try {
        const entries = await this.debit(input);
        await action(undefined, entries);
        return entries;
      } catch (error) {
        if (walletSnapshot)
          this.balancesByPlayer.set(input.playerId, walletSnapshot);
        else this.balancesByPlayer.delete(input.playerId);
        for (let index = this.entries.length - 1; index >= 0; index -= 1) {
          const entry = this.entries[index]!;
          if (
            entry.playerId === input.playerId &&
            !previousEntryIds.has(entry.id)
          ) {
            this.entries.splice(index, 1);
          }
        }
        if (previousOperation)
          this.idempotencyIndex.set(dedupeKey, previousOperation);
        else this.idempotencyIndex.delete(dedupeKey);
        throw error;
      }
    });
  }

  private async mutatePersisted(
    operation: "credit" | "debit",
    input: LedgerMutationInput,
    transactionAction?: DebitTransactionAction,
  ): Promise<ResourceLedgerEntry[]> {
    const pool = this.pool!;
    const dedupeKey = `${operation}:${input.playerId}:${input.idempotencyKey}`;
    const grants = input.grants.map((grant) => {
      if (!isValidResourceType(grant.resource)) {
        throw new ApiRouteError(
          400,
          "INVALID_RESOURCE",
          `Unknown resource type: ${grant.resource}`,
        );
      }
      if (!Number.isSafeInteger(grant.quantity) || grant.quantity <= 0) {
        throw new ApiRouteError(
          400,
          "INVALID_QUANTITY",
          `${operation === "credit" ? "Credit" : "Debit"} quantity must be a positive integer`,
        );
      }
      return { resource: grant.resource, quantity: grant.quantity };
    });

    const client = await pool.connect();
    let created: ResourceLedgerEntry[];
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `${input.playerId}:${operation}:${input.idempotencyKey}`,
      ]);
      const existing = await client.query<{ entry_ids: string[] }>(
        `SELECT entry_ids FROM resource_operations
         WHERE player_id = $1 AND operation = $2 AND idempotency_key = $3`,
        [input.playerId, operation, input.idempotencyKey],
      );
      if (existing.rows[0]) {
        created = await this.loadEntries(client, existing.rows[0].entry_ids);
        await client.query("COMMIT");
        this.cacheEntries(dedupeKey, created, false);
        return created;
      }

      const totals = new Map<ResourceType, number>();
      for (const grant of grants) {
        totals.set(
          grant.resource,
          (totals.get(grant.resource) ?? 0) + grant.quantity,
        );
      }

      if (operation === "debit") {
        const resources = [...totals.keys()].sort();
        for (const resource of resources) {
          await client.query(
            `INSERT INTO player_balances (player_id, resource, quantity)
             VALUES ($1, $2, 0) ON CONFLICT (player_id, resource) DO NOTHING`,
            [input.playerId, resource],
          );
        }
        const balanceRows = await client.query<{
          resource: string;
          quantity: string;
        }>(
          `SELECT resource, quantity FROM player_balances
           WHERE player_id = $1 AND resource = ANY($2::text[])
           ORDER BY resource FOR UPDATE`,
          [input.playerId, resources],
        );
        const balances = new Map(
          balanceRows.rows.map((row) => [row.resource, Number(row.quantity)]),
        );
        for (const [resource, needed] of totals) {
          const current = balances.get(resource) ?? 0;
          if (current < needed) {
            throw new ApiRouteError(
              409,
              "INSUFFICIENT_RESOURCES",
              `Insufficient ${resource}: required ${needed}, available ${current}`,
            );
          }
        }
      }

      created = [];
      for (const grant of grants) {
        const delta = operation === "credit" ? grant.quantity : -grant.quantity;
        // A debit cannot be an upsert: PostgreSQL checks `quantity >= 0` on
        // the row proposed for insert, the negative delta, before it ever
        // reaches ON CONFLICT. The row exists and is locked, from above.
        const balanceResult = await client.query<{ quantity: string }>(
          operation === "debit"
            ? `UPDATE player_balances SET quantity = quantity + $3
               WHERE player_id = $1 AND resource = $2
               RETURNING quantity`
            : `INSERT INTO player_balances (player_id, resource, quantity)
               VALUES ($1, $2, $3)
               ON CONFLICT (player_id, resource)
               DO UPDATE SET
                 quantity = player_balances.quantity + EXCLUDED.quantity
               RETURNING quantity`,
          [input.playerId, grant.resource, delta],
        );
        const balanceAfter = Number(balanceResult.rows[0]!.quantity);
        if (balanceAfter < 0) {
          throw new ApiRouteError(
            409,
            "INSUFFICIENT_RESOURCES",
            `Insufficient ${grant.resource}`,
          );
        }

        const entry: ResourceLedgerEntry = {
          id: `led_${randomUUID()}`,
          playerId: input.playerId,
          resource: grant.resource,
          delta,
          balanceAfter,
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          reason: input.reason,
          idempotencyKey: input.idempotencyKey,
          createdAt: input.timestamp,
        };
        await client.query(
          `INSERT INTO resource_ledger_entries (
             id, player_id, resource, delta, balance_after, source_type,
             source_id, reason, idempotency_key, created_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            entry.id,
            entry.playerId,
            entry.resource,
            entry.delta,
            entry.balanceAfter,
            entry.sourceType,
            entry.sourceId,
            entry.reason,
            entry.idempotencyKey,
            entry.createdAt,
          ],
        );
        created.push(entry);
      }

      await transactionAction?.(client, created);

      await client.query(
        `INSERT INTO resource_operations (
           player_id, operation, idempotency_key, entry_ids
         ) VALUES ($1, $2, $3, $4::jsonb)`,
        [
          input.playerId,
          operation,
          input.idempotencyKey,
          JSON.stringify(created.map((entry) => entry.id)),
        ],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    this.cacheEntries(dedupeKey, created);
    return created;
  }

  private async loadEntries(
    client: PoolClient,
    ids: readonly string[],
  ): Promise<ResourceLedgerEntry[]> {
    if (ids.length === 0) return [];
    const result = await client.query<{
      id: string;
      player_id: string;
      resource: string;
      delta: string;
      balance_after: string;
      source_type: string;
      source_id: string;
      reason: string;
      idempotency_key: string;
      created_at: Date;
    }>(
      `SELECT id, player_id, resource, delta, balance_after, source_type,
              source_id, reason, idempotency_key, created_at
       FROM resource_ledger_entries WHERE id = ANY($1::text[])
       ORDER BY sequence`,
      [ids],
    );
    return result.rows.map((row) => ({
      id: row.id,
      playerId: row.player_id,
      resource: row.resource as ResourceType,
      delta: Number(row.delta),
      balanceAfter: Number(row.balance_after),
      sourceType: row.source_type as LedgerSourceType,
      sourceId: row.source_id,
      reason: row.reason,
      idempotencyKey: row.idempotency_key,
      createdAt: row.created_at.toISOString(),
    }));
  }

  private cacheEntries(
    dedupeKey: string,
    created: ResourceLedgerEntry[],
    updateBalances = true,
  ): void {
    this.idempotencyIndex.set(dedupeKey, created);
    for (const entry of created) {
      if (updateBalances) {
        const wallet = this.getOrCreateWallet(entry.playerId);
        wallet.set(entry.resource, entry.balanceAfter);
      }
      if (!this.entries.some((existing) => existing.id === entry.id)) {
        this.entries.push(entry);
      }
    }
  }
}
