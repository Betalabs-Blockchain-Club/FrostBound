import {
  POLYGON_AMOY_CHAIN_ID,
  type WalletClaimRecord,
} from "@frostbound/contracts";
import type { ProtectedSignerAdapter } from "./signer.js";
import type { DurableAllocationStore } from "./store.js";

/**
 * Serialized distribution worker.
 * - Uses a single-worker processing lock so signer nonces never collide.
 * - Persists `signerNonce` before broadcast and `transactionHash` immediately after.
 * - On ambiguous broadcast error, transitions to `RECONCILIATION_REQUIRED`
 *   instead of blindly re-broadcasting a second transfer.
 */
export class DistributionWorker {
  private processingLock: Promise<void> = Promise.resolve();

  constructor(
    private readonly store: DurableAllocationStore,
    private readonly signer: ProtectedSignerAdapter,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async drainQueue(): Promise<WalletClaimRecord[]> {
    const run = this.processingLock.then(() => this.processAllInternal());
    this.processingLock = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async processAllInternal(): Promise<WalletClaimRecord[]> {
    const processed: WalletClaimRecord[] = [];
    for (const operationId of this.store.peekQueue()) {
      if (this.store.isPaused()) {
        break;
      }
      const claim = this.store.getClaimByOperationId(operationId);
      if (!claim) {
        this.store.dequeue(operationId);
        continue;
      }

      if (claim.status === "QUEUED") {
        const updated = await this.dispatchQueuedClaim(claim);
        processed.push(updated);
      } else if (
        claim.status === "SUBMITTED" ||
        claim.status === "CONFIRMING"
      ) {
        const reconciled = await this.reconcileOperation(operationId);
        processed.push(reconciled);
      } else {
        this.store.dequeue(operationId);
      }
    }
    return processed;
  }

  private async allocateSerializedNonce(): Promise<number> {
    const persisted = this.store.getNextNonce();
    const chainNonce = await this.signer.getNextChainNonce();
    const chosen =
      persisted === null ? chainNonce : Math.max(persisted, chainNonce);
    this.store.setNextNonce(chosen + 1);
    return chosen;
  }

  private async dispatchQueuedClaim(
    claim: WalletClaimRecord,
  ): Promise<WalletClaimRecord> {
    // If this claim already has a persisted nonce from a crash before hash persistence,
    // reconcile first rather than assigning a new nonce or rebroadcasting blindly.
    if (claim.signerNonce !== undefined) {
      return this.reconcileOperation(claim.operationId);
    }

    const nonce = await this.allocateSerializedNonce();
    const reserved: WalletClaimRecord = {
      ...claim,
      signerNonce: nonce,
      updatedAt: this.now().toISOString(),
    };
    this.store.upsertClaim(reserved);

    try {
      const broadcast = await this.signer.signAndBroadcastTransfer({
        to: reserved.recipientAddress as `0x${string}`,
        valueWei: reserved.amountWei,
        nonce,
        chainId: POLYGON_AMOY_CHAIN_ID,
      });

      const submitted: WalletClaimRecord = {
        ...reserved,
        status: "SUBMITTED",
        transactionHash: broadcast.transactionHash,
        updatedAt: this.now().toISOString(),
      };
      this.store.upsertClaim(submitted);

      return this.checkReceiptAndFinalize(submitted);
    } catch (error) {
      const needsReconcile: WalletClaimRecord = {
        ...reserved,
        status: "RECONCILIATION_REQUIRED",
        lastError:
          error instanceof Error ? error.message : "Ambiguous broadcast error",
        updatedAt: this.now().toISOString(),
      };
      this.store.upsertClaim(needsReconcile);
      this.store.dequeue(reserved.operationId);
      return needsReconcile;
    }
  }

  async reconcileOperation(operationId: string): Promise<WalletClaimRecord> {
    const claim = this.store.getClaimByOperationId(operationId);
    if (!claim) {
      throw new Error(`Unknown allocation operation: ${operationId}`);
    }

    if (claim.status === "CONFIRMED") {
      this.store.dequeue(operationId);
      return claim;
    }

    let hash = claim.transactionHash;
    if (!hash && claim.signerNonce !== undefined) {
      const discovered = await this.signer.findTransactionByNonce(
        claim.signerNonce,
      );
      if (discovered) {
        hash = discovered;
      }
    }

    if (!hash) {
      // Confirmed absent from chain for that nonce; keep status for operator review or explicit retry.
      const unresolved: WalletClaimRecord = {
        ...claim,
        status: "RECONCILIATION_REQUIRED",
        lastError: "No on-chain transaction observed for reserved nonce",
        updatedAt: this.now().toISOString(),
      };
      this.store.upsertClaim(unresolved);
      this.store.dequeue(operationId);
      return unresolved;
    }

    return this.checkReceiptAndFinalize({
      ...claim,
      transactionHash: hash,
    });
  }

  private async checkReceiptAndFinalize(
    claim: WalletClaimRecord,
  ): Promise<WalletClaimRecord> {
    if (!claim.transactionHash) return claim;
    const receipt = await this.signer.getTransactionReceipt(
      claim.transactionHash,
    );
    const timestamp = this.now().toISOString();

    if (receipt.status === "confirmed") {
      const confirmed: WalletClaimRecord = {
        ...claim,
        status: "CONFIRMED",
        ...(receipt.blockNumber !== undefined
          ? { blockNumber: receipt.blockNumber }
          : {}),
        ...(receipt.gasUsed !== undefined ? { gasUsed: receipt.gasUsed } : {}),
        ...(receipt.effectiveGasPriceWei !== undefined
          ? { effectiveGasPriceWei: receipt.effectiveGasPriceWei }
          : {}),
        confirmedAt: timestamp,
        updatedAt: timestamp,
      };
      this.store.upsertClaim(confirmed);
      this.store.dequeue(claim.operationId);
      return confirmed;
    }

    if (receipt.status === "reverted") {
      const failed: WalletClaimRecord = {
        ...claim,
        status: "FAILED",
        lastError: "On-chain transfer reverted",
        updatedAt: timestamp,
      };
      this.store.upsertClaim(failed);
      this.store.dequeue(claim.operationId);
      return failed;
    }

    const confirming: WalletClaimRecord = {
      ...claim,
      status: "CONFIRMING",
      updatedAt: timestamp,
    };
    this.store.upsertClaim(confirming);
    return confirming;
  }
}
