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
import {
  verifyObservedPaymentAgainstQuote,
  type PaymentVerificationPolicy,
} from "./verifier.js";

export interface InventoryGrantSink {
  grantPurchasedItem(
    playerId: PlayerId,
    grant: OwnedItemGrant,
  ): Promise<void> | void;
  getOwnedItems(playerId: PlayerId): OwnedItemGrant[];
}

export class InMemoryInventoryGrantSink implements InventoryGrantSink {
  private readonly itemsByPlayer = new Map<PlayerId, OwnedItemGrant[]>();
  private readonly grantedPurchaseIds = new Set<string>();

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
  ) {}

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

    const quote = this.market.getQuoteForPlayer(
      playerId,
      validation.data.quoteId,
      this.now(),
    );
    return this.withQuoteLock(quote.id, () => {
      const purchase = this.getOrCreatePurchaseForQuote(quote);
      if (purchase.status === "FULFILLED") {
        return { ...purchase };
      }

      purchase.hintedTransactionHash = validation.data.transactionHash;
      if (
        purchase.status === "QUOTE_CREATED" ||
        purchase.status === "AWAITING_WALLET_SIGNATURE"
      ) {
        purchase.status = "SUBMITTED";
        this.market.updateQuoteStatusInternal(quote.id, "submitted");
      }
      purchase.updatedAt = this.now().toISOString();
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
      }
      return null;
    }

    return this.withQuoteLock(quote.id, async () => {
      const purchase = this.getOrCreatePurchaseForQuote(quote);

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
          this.market.updateQuoteStatusInternal(quote.id, "expired");
        } else if (outcome.nextStatus === "REVERTED") {
          this.market.updateQuoteStatusInternal(quote.id, "failed");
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
        }
        return { ...purchase };
      }

      // Atomic fulfillment
      this.consumedHashes.add(observation.hash.toLowerCase());
      this.consumedReferences.add(quote.paymentReference.toLowerCase());

      await this.inventory.grantPurchasedItem(purchase.playerId, {
        itemId: purchase.itemId,
        quantity: 1,
        sourcePurchaseId: purchase.id,
        grantedAt: timestamp,
        leaderboardPointsAwarded: 0,
      });

      purchase.status = "FULFILLED";
      purchase.verifiedTransactionHash = observation.hash.toLowerCase();
      if (observation.blockNumber !== undefined) {
        purchase.blockNumber = observation.blockNumber;
      }
      delete purchase.failureReason;
      purchase.fulfilledAt = timestamp;
      purchase.updatedAt = timestamp;
      purchase.leaderboardPointsAwarded = 0;

      this.market.updateQuoteStatusInternal(quote.id, "fulfilled");
      this.auditLogs.push({
        id: `paud_${randomUUID()}`,
        actorId: "system_watcher",
        purchaseId: purchase.id,
        action: "fulfilled",
        reason: `Verified on-chain tx ${observation.hash}`,
        timestamp,
      });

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

  adminReconcile(
    adminId: PlayerId,
    purchaseId: string,
    nextStatus: "MANUAL_REVIEW" | "FAILED",
    reason: string,
  ): { purchase: PurchaseRecord; audit: PurchaseAuditEvent } {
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
    return { purchase: { ...purchase }, audit };
  }
}
