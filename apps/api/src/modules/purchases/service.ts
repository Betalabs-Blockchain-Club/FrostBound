import { randomUUID } from "node:crypto";
import {
  assertZeroPurchasePoints,
  POLYGON_AMOY_CHAIN_ID,
  validateSubmitHashHint,
  type AuthoritativePurchaseQuote,
  type OnChainPaymentObservation,
  type OwnedItemGrant,
  type PlayerId,
  type PurchaseRecord,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { MarketService } from "../market/service.js";
import type { Pool, PoolClient } from "pg";
import {
  verifyObservedPaymentAgainstQuote,
  type PaymentVerificationPolicy,
} from "./verifier.js";

export interface InventoryGrantSink {
  initialize?(): Promise<void>;
  refreshPlayer?(playerId: PlayerId): Promise<void>;
  grantPurchasedItem(
    playerId: PlayerId,
    grant: OwnedItemGrant,
    client?: PoolClient,
  ): Promise<void> | void;
  getOwnedItems(playerId: PlayerId): OwnedItemGrant[];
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

export interface PurchaseAuditEvent {
  id: string;
  actorId: PlayerId;
  purchaseId: string;
  action: "reconcile" | "fulfilled";
  reason: string;
  timestamp: string;
}

export class PurchaseService {
  private readonly purchasesById = new Map<string, PurchaseRecord>();
  private readonly purchaseIdByQuoteId = new Map<string, string>();
  private readonly unmatchedObservations = new Map<
    string,
    OnChainPaymentObservation & { reason: string; observedAt: string }
  >();
  private readonly consumedHashes = new Set<string>();
  private readonly consumedReferences = new Set<string>();
  private readonly quoteLocks = new Map<string, Promise<unknown>>();
  private readonly auditLogs: PurchaseAuditEvent[] = [];

  constructor(
    private readonly market: MarketService,
    readonly inventory: InventoryGrantSink = new InMemoryInventoryGrantSink(),
    private readonly policy: PaymentVerificationPolicy = {
      minConfirmations: 2,
    },
    private readonly now: () => Date = () => new Date(),
    private readonly pool?: Pool,
  ) {}

  async initialize(): Promise<void> {
    if (!this.pool) return;
    const [purchases, observations, audit] = await Promise.all([
      this.pool.query<{ data: PurchaseRecord }>("SELECT data FROM purchases"),
      this.pool.query<{
        transaction_hash: string;
        observation: OnChainPaymentObservation;
        reason: string | null;
        observed_at: Date;
      }>(
        `SELECT transaction_hash, observation, reason, observed_at
         FROM purchase_observations`,
      ),
      this.pool.query<{
        id: string;
        actor_id: string;
        purchase_id: string;
        action: "reconcile" | "fulfilled";
        reason: string;
        created_at: Date;
      }>(
        `SELECT id, actor_id, purchase_id, action, reason, created_at
         FROM purchase_audit_events`,
      ),
    ]);

    this.purchasesById.clear();
    this.purchaseIdByQuoteId.clear();
    this.consumedHashes.clear();
    this.consumedReferences.clear();
    for (const row of purchases.rows) {
      const purchase = row.data;
      this.purchasesById.set(purchase.id, purchase);
      this.purchaseIdByQuoteId.set(purchase.quoteId, purchase.id);
      if (purchase.verifiedTransactionHash) {
        this.consumedHashes.add(purchase.verifiedTransactionHash.toLowerCase());
        this.consumedReferences.add(purchase.paymentReference.toLowerCase());
      }
    }

    this.unmatchedObservations.clear();
    for (const row of observations.rows) {
      if (!row.reason) continue;
      this.unmatchedObservations.set(row.transaction_hash.toLowerCase(), {
        ...row.observation,
        reason: row.reason,
        observedAt: row.observed_at.toISOString(),
      });
    }

    this.auditLogs.splice(
      0,
      this.auditLogs.length,
      ...audit.rows.map((row) => ({
        id: row.id,
        actorId: row.actor_id,
        purchaseId: row.purchase_id,
        action: row.action,
        reason: row.reason,
        timestamp: row.created_at.toISOString(),
      })),
    );
  }

  private async withQuoteLock<T>(
    quoteId: string,
    fn: () => Promise<T> | T,
  ): Promise<T> {
    const prev = this.quoteLocks.get(quoteId) ?? Promise.resolve();
    const next = prev.then(
      () => fn(),
      () => fn(),
    );
    const tail = next.catch(() => undefined);
    this.quoteLocks.set(quoteId, tail);
    try {
      return await next;
    } finally {
      if (this.quoteLocks.get(quoteId) === tail) {
        this.quoteLocks.delete(quoteId);
      }
    }
  }

  private getOrCreatePurchaseForQuote(
    quote: AuthoritativePurchaseQuote,
  ): PurchaseRecord {
    const existingId = this.purchaseIdByQuoteId.get(quote.id);
    if (existingId) {
      return this.purchasesById.get(existingId)!;
    }

    const timestamp = this.now().toISOString();
    const record: PurchaseRecord = {
      id: `pur_${randomUUID()}`,
      quoteId: quote.id,
      playerId: quote.playerId,
      itemId: quote.itemId,
      walletAddress: quote.walletAddress,
      recipientAddress: quote.recipientAddress,
      amountWei: quote.amountWei,
      chainId: POLYGON_AMOY_CHAIN_ID,
      paymentReference: quote.paymentReference,
      status: "QUOTE_CREATED",
      leaderboardPointsAwarded: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.purchasesById.set(record.id, record);
    this.purchaseIdByQuoteId.set(quote.id, record.id);
    return record;
  }

  /**
   * Accepts a client transaction hash strictly as a lookup hint.
   * Never marks a purchase paid or grants an item.
   */
  async submitHashHint(
    playerId: PlayerId,
    rawBody: unknown,
  ): Promise<PurchaseRecord> {
    const validation = validateSubmitHashHint(rawBody);
    if (!validation.valid) {
      throw new ApiRouteError(400, "VALIDATION_ERROR", validation.error);
    }

    const quote = await this.market.getQuoteForPlayer(
      playerId,
      validation.data.quoteId,
      this.now(),
    );
    return this.withQuoteLock(quote.id, async () => {
      const purchase = await this.ensurePurchaseForQuote(quote);
      if (purchase.status === "FULFILLED") {
        return { ...purchase };
      }

      purchase.hintedTransactionHash = validation.data.transactionHash;
      if (
        purchase.status === "QUOTE_CREATED" ||
        purchase.status === "AWAITING_WALLET_SIGNATURE"
      ) {
        purchase.status = "SUBMITTED";
        await this.market.updateQuoteStatusInternal(quote.id, "submitted");
      }
      purchase.updatedAt = this.now().toISOString();
      await this.savePurchase(purchase);
      return { ...purchase };
    });
  }

  /**
   * Authoritative watcher/indexer entry point. Works even if the player closed
   * their browser before calling `submitHashHint`.
   */
  async processChainObservation(
    observation: OnChainPaymentObservation,
  ): Promise<PurchaseRecord | null> {
    const quote = observation.paymentReference
      ? this.market.getQuoteByReferenceInternal(observation.paymentReference)
      : undefined;

    if (!quote) {
      if (observation.receiptStatus === "success") {
        this.unmatchedObservations.set(observation.hash.toLowerCase(), {
          ...observation,
          reason:
            "No matching server quote for paymentReference (amount/time alone is never matched)",
          observedAt: this.now().toISOString(),
        });
        await this.saveObservation(
          observation,
          "No matching server quote for paymentReference (amount/time alone is never matched)",
          this.now().toISOString(),
        );
      }
      return null;
    }

    return this.withQuoteLock(quote.id, async () => {
      const purchase = await this.ensurePurchaseForQuote(quote);

      // Idempotent fulfillment: already fulfilled purchases never re-grant
      if (purchase.status === "FULFILLED" && purchase.fulfilledAt) {
        return { ...purchase };
      }

      const outcome = verifyObservedPaymentAgainstQuote(
        quote,
        observation,
        this.consumedHashes,
        this.consumedReferences,
        this.policy,
      );

      const timestamp = this.now().toISOString();
      if (!outcome.verified) {
        purchase.status = outcome.nextStatus;
        purchase.failureReason = outcome.reason;
        purchase.updatedAt = timestamp;
        if (outcome.nextStatus === "EXPIRED") {
          await this.market.updateQuoteStatusInternal(quote.id, "expired");
        } else if (outcome.nextStatus === "REVERTED") {
          await this.market.updateQuoteStatusInternal(quote.id, "failed");
        }
        if (
          outcome.nextStatus === "UNMATCHED" ||
          outcome.nextStatus === "MANUAL_REVIEW" ||
          outcome.nextStatus === "EXPIRED"
        ) {
          this.unmatchedObservations.set(observation.hash.toLowerCase(), {
            ...observation,
            reason: outcome.reason,
            observedAt: timestamp,
          });
          await this.saveObservation(observation, outcome.reason, timestamp);
        }
        await this.savePurchase(purchase);
        return { ...purchase };
      }

      const previousPurchase = { ...purchase };
      purchase.status = "FULFILLED";
      purchase.verifiedTransactionHash = observation.hash.toLowerCase();
      if (observation.blockNumber !== undefined) {
        purchase.blockNumber = observation.blockNumber;
      }
      delete purchase.failureReason;
      purchase.fulfilledAt = timestamp;
      purchase.updatedAt = timestamp;
      purchase.leaderboardPointsAwarded = 0;

      const audit: PurchaseAuditEvent = {
        id: `paud_${randomUUID()}`,
        actorId: "system_watcher",
        purchaseId: purchase.id,
        action: "fulfilled",
        reason: `Verified on-chain tx ${observation.hash}`,
        timestamp,
      };

      if (this.pool) {
        const client = await this.pool.connect();
        let alreadyFulfilled: PurchaseRecord | undefined;
        try {
          await client.query("BEGIN");
          const current = await client.query<{
            status: string;
            data: PurchaseRecord;
          }>("SELECT status, data FROM purchases WHERE id = $1 FOR UPDATE", [
            purchase.id,
          ]);
          if (current.rows[0]?.status === "FULFILLED") {
            alreadyFulfilled = current.rows[0].data;
            await client.query("COMMIT");
          } else {
            await client.query(
              `INSERT INTO purchase_observations
                 (transaction_hash, payment_reference, observation, observed_at)
               VALUES ($1, $2, $3::jsonb, $4)`,
              [
                observation.hash.toLowerCase(),
                quote.paymentReference.toLowerCase(),
                JSON.stringify(observation),
                timestamp,
              ],
            );
            await this.savePurchase(purchase, client);
            await this.inventory.grantPurchasedItem(
              purchase.playerId,
              {
                itemId: purchase.itemId,
                quantity: 1,
                sourcePurchaseId: purchase.id,
                grantedAt: timestamp,
                leaderboardPointsAwarded: 0,
              },
              client,
            );
            await client.query(
              `UPDATE purchase_quotes
               SET status = 'fulfilled',
                   data = jsonb_set(data, '{status}', to_jsonb('fulfilled'::text))
               WHERE id = $1`,
              [quote.id],
            );
            await this.saveAudit(audit, client);
            await client.query("COMMIT");
          }
        } catch (error) {
          await client.query("ROLLBACK");
          this.purchasesById.set(purchase.id, previousPurchase);
          if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "23505"
          ) {
            throw new ApiRouteError(
              409,
              "PAYMENT_ALREADY_USED",
              "This transaction or payment reference has already been used",
            );
          }
          throw error;
        } finally {
          client.release();
        }
        if (alreadyFulfilled) {
          this.purchasesById.set(alreadyFulfilled.id, alreadyFulfilled);
          if (alreadyFulfilled.verifiedTransactionHash) {
            this.consumedHashes.add(
              alreadyFulfilled.verifiedTransactionHash.toLowerCase(),
            );
          }
          this.consumedReferences.add(
            alreadyFulfilled.paymentReference.toLowerCase(),
          );
          await this.inventory.initialize?.();
          await this.market.updateQuoteStatusInternal(quote.id, "fulfilled");
          return { ...alreadyFulfilled };
        }
        await this.inventory.initialize?.();
        await this.market.updateQuoteStatusInternal(quote.id, "fulfilled");
      } else {
        await this.inventory.grantPurchasedItem(purchase.playerId, {
          itemId: purchase.itemId,
          quantity: 1,
          sourcePurchaseId: purchase.id,
          grantedAt: timestamp,
          leaderboardPointsAwarded: 0,
        });
        await this.market.updateQuoteStatusInternal(quote.id, "fulfilled");
      }

      this.consumedHashes.add(observation.hash.toLowerCase());
      this.consumedReferences.add(quote.paymentReference.toLowerCase());
      this.auditLogs.push(audit);

      return { ...purchase };
    });
  }

  listPurchasesForPlayer(playerId: PlayerId): PurchaseRecord[] {
    return Array.from(this.purchasesById.values())
      .filter((p) => p.playerId === playerId)
      .map((p) => ({ ...p }));
  }

  getPurchaseForPlayer(playerId: PlayerId, purchaseId: string): PurchaseRecord {
    const purchase = this.purchasesById.get(purchaseId);
    if (!purchase) {
      throw new ApiRouteError(
        404,
        "PURCHASE_NOT_FOUND",
        `Purchase ${purchaseId} not found`,
      );
    }
    if (purchase.playerId !== playerId) {
      throw new ApiRouteError(
        403,
        "FORBIDDEN",
        "Cannot access another player's purchase",
      );
    }
    return { ...purchase };
  }

  listUnmatched(): Array<
    OnChainPaymentObservation & { reason: string; observedAt: string }
  > {
    return Array.from(this.unmatchedObservations.values());
  }

  listAuditEvents(): PurchaseAuditEvent[] {
    return this.auditLogs.map((event) => ({ ...event }));
  }

  async adminReconcile(
    adminId: PlayerId,
    purchaseId: string,
    nextStatus: "MANUAL_REVIEW" | "FAILED",
    reason: string,
  ): Promise<{ purchase: PurchaseRecord; audit: PurchaseAuditEvent }> {
    const purchase = this.purchasesById.get(purchaseId);
    if (!purchase) {
      throw new ApiRouteError(
        404,
        "PURCHASE_NOT_FOUND",
        `Purchase ${purchaseId} not found`,
      );
    }
    const timestamp = this.now().toISOString();
    purchase.status = nextStatus === "FAILED" ? "REVERTED" : "MANUAL_REVIEW";
    purchase.failureReason = reason;
    purchase.updatedAt = timestamp;

    const audit: PurchaseAuditEvent = {
      id: `paud_${randomUUID()}`,
      actorId: adminId,
      purchaseId: purchase.id,
      action: "reconcile",
      reason,
      timestamp,
    };
    this.auditLogs.push(audit);
    await this.savePurchase(purchase);
    await this.saveAudit(audit);
    return { purchase: { ...purchase }, audit };
  }

  private async savePurchase(
    purchase: PurchaseRecord,
    client?: PoolClient,
  ): Promise<void> {
    if (!this.pool) return;
    const executor = client ?? this.pool;
    await executor.query(
      `INSERT INTO purchases (
         id, quote_id, player_id, payment_reference, item_id, status,
         hinted_transaction_hash, verified_transaction_hash, block_number,
         leaderboard_points_awarded, data, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         hinted_transaction_hash = EXCLUDED.hinted_transaction_hash,
         verified_transaction_hash = EXCLUDED.verified_transaction_hash,
         block_number = EXCLUDED.block_number,
         leaderboard_points_awarded = EXCLUDED.leaderboard_points_awarded,
         data = EXCLUDED.data,
         updated_at = EXCLUDED.updated_at`,
      [
        purchase.id,
        purchase.quoteId,
        purchase.playerId,
        purchase.paymentReference,
        purchase.itemId,
        purchase.status,
        purchase.hintedTransactionHash ?? null,
        purchase.verifiedTransactionHash ?? null,
        purchase.blockNumber ?? null,
        purchase.leaderboardPointsAwarded,
        JSON.stringify(purchase),
        purchase.createdAt,
        purchase.updatedAt,
      ],
    );
  }

  private async ensurePurchaseForQuote(
    quote: AuthoritativePurchaseQuote,
  ): Promise<PurchaseRecord> {
    const purchase = this.getOrCreatePurchaseForQuote(quote);
    if (!this.pool) return purchase;

    const inserted = await this.pool.query<{ data: PurchaseRecord }>(
      `INSERT INTO purchases (
         id, quote_id, player_id, payment_reference, item_id, status,
         hinted_transaction_hash, verified_transaction_hash, block_number,
         leaderboard_points_awarded, data, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13)
       ON CONFLICT (quote_id) DO NOTHING
       RETURNING data`,
      [
        purchase.id,
        purchase.quoteId,
        purchase.playerId,
        purchase.paymentReference,
        purchase.itemId,
        purchase.status,
        purchase.hintedTransactionHash ?? null,
        purchase.verifiedTransactionHash ?? null,
        purchase.blockNumber ?? null,
        purchase.leaderboardPointsAwarded,
        JSON.stringify(purchase),
        purchase.createdAt,
        purchase.updatedAt,
      ],
    );
    const persisted =
      inserted.rows[0]?.data ??
      (
        await this.pool.query<{ data: PurchaseRecord }>(
          "SELECT data FROM purchases WHERE quote_id = $1",
          [quote.id],
        )
      ).rows[0]?.data;
    if (!persisted) throw new Error("Unable to persist purchase quote");

    if (persisted.id !== purchase.id) {
      this.purchasesById.delete(purchase.id);
      this.purchasesById.set(persisted.id, persisted);
      this.purchaseIdByQuoteId.set(quote.id, persisted.id);
    }
    return persisted;
  }

  private async saveObservation(
    observation: OnChainPaymentObservation,
    reason: string,
    timestamp: string,
  ): Promise<void> {
    if (!this.pool) return;
    await this.pool.query(
      `INSERT INTO purchase_observations
         (transaction_hash, payment_reference, observation, reason, observed_at)
       VALUES ($1, $2, $3::jsonb, $4, $5)
       ON CONFLICT (transaction_hash) DO UPDATE
       SET observation = EXCLUDED.observation, reason = EXCLUDED.reason,
           observed_at = EXCLUDED.observed_at`,
      [
        observation.hash.toLowerCase(),
        null,
        JSON.stringify(observation),
        reason,
        timestamp,
      ],
    );
  }

  private async saveAudit(
    audit: PurchaseAuditEvent,
    client?: PoolClient,
  ): Promise<void> {
    if (!this.pool) return;
    await (client ?? this.pool).query(
      `INSERT INTO purchase_audit_events
         (id, actor_id, purchase_id, action, reason, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING`,
      [
        audit.id,
        audit.actorId,
        audit.purchaseId,
        audit.action,
        audit.reason,
        audit.timestamp,
      ],
    );
  }
}
