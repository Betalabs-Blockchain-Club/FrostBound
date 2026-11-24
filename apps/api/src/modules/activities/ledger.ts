import { randomUUID } from "node:crypto";
import {
  isValidResourceType,
  RESOURCE_TYPES,
  type LedgerSourceType,
  type PlayerId,
  type ResourceBalance,
  type ResourceLedgerEntry,
  type ResourceType,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";

export interface LedgerMutationInput {
  playerId: PlayerId;
  grants: readonly ResourceBalance[];
  sourceType: LedgerSourceType;
  sourceId: string;
  reason: string;
  idempotencyKey: string;
  timestamp: string;
}

export class ResourceLedgerService {
  private readonly entries: ResourceLedgerEntry[] = [];
  private readonly balancesByPlayer = new Map<
    PlayerId,
    Map<ResourceType, number>
  >();
  private readonly idempotencyIndex = new Map<string, ResourceLedgerEntry[]>();
  private readonly locks = new Map<PlayerId, Promise<unknown>>();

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

  credit(input: LedgerMutationInput): ResourceLedgerEntry[] {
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

  debit(input: LedgerMutationInput): ResourceLedgerEntry[] {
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
}
