import { randomUUID } from "node:crypto";
import {
  POLYGON_AMOY_CHAIN_ID,
  PROPOSED_STARTER_ALLOCATION_WEI,
  validateAllocationConfig,
  type AllocationPolicyConfig,
  type ClaimStatusResponse,
  type DistributionAuditRecord,
  type PlayerId,
  type WalletClaimRecord,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { WalletService } from "../wallet/service.js";
import type { ProtectedSignerAdapter } from "./signer.js";
import {
  InMemoryDurableAllocationStore,
  type DurableAllocationStore,
} from "./store.js";
import { DistributionWorker } from "./worker.js";

export class AllocationService {
  readonly policy: AllocationPolicyConfig;
  readonly worker: DistributionWorker;
  private readonly claimLocks = new Map<PlayerId, Promise<unknown>>();

  constructor(
    private readonly walletService: WalletService,
    signer: ProtectedSignerAdapter,
    readonly store: DurableAllocationStore = new InMemoryDurableAllocationStore(),
    policyOverrides: Partial<AllocationPolicyConfig> = {},
    private readonly now: () => Date = () => new Date(),
  ) {
    this.policy = {
      workerEnabled: false,
      organizerApproved: false,
      paused: store.isPaused(),
      allocationWei: PROPOSED_STARTER_ALLOCATION_WEI,
      participantCap: 0,
      globalAllocationCapWei: "0",
      eventWalletAddress: signer.getEventWalletAddress(),
      chainId: POLYGON_AMOY_CHAIN_ID,
      note: "Proposed 0.001 POL allocation remains unconfirmed and disabled until organizer approval.",
      ...policyOverrides,
    };
    const validation = validateAllocationConfig(this.policy);
    if (!validation.valid) {
      throw new Error(
        `Invalid allocation policy configuration: ${validation.errors.join("; ")}`,
      );
    }
    this.worker = new DistributionWorker(store, signer, now);
  }

  private async withPlayerLock<T>(
    playerId: PlayerId,
    fn: () => Promise<T> | T,
  ): Promise<T> {
    const prev = this.claimLocks.get(playerId) ?? Promise.resolve();
    const next = prev.then(
      () => fn(),
      () => fn(),
    );
    const tail = next.catch(() => undefined);
    this.claimLocks.set(playerId, tail);
    try {
      return await next;
    } finally {
      if (this.claimLocks.get(playerId) === tail) {
        this.claimLocks.delete(playerId);
      }
    }
  }

  getClaimStatus(playerId: PlayerId): ClaimStatusResponse {
    const walletStatus = this.walletService.getStatus(playerId);
    const existingClaim = this.store.getClaimByPlayer(playerId) ?? null;
    const paused = this.store.isPaused();
    const effectivePolicy: AllocationPolicyConfig = {
      ...this.policy,
      paused,
    };

    if (existingClaim) {
      return {
        claim: existingClaim,
        policy: effectivePolicy,
        canClaim: false,
        reason: `Existing allocation claim is ${existingClaim.status}`,
      };
    }

    if (!effectivePolicy.workerEnabled || !effectivePolicy.organizerApproved) {
      return {
        claim: null,
        policy: effectivePolicy,
        canClaim: false,
        reason:
          "Starter POL allocation is disabled pending organizer approval.",
      };
    }

    if (paused) {
      return {
        claim: null,
        policy: effectivePolicy,
        canClaim: false,
        reason: "POL distribution is currently paused by an administrator.",
      };
    }

    if (!walletStatus.verified || !walletStatus.address) {
      return {
        claim: null,
        policy: effectivePolicy,
        canClaim: false,
        reason:
          "Verify Polygon Amoy wallet ownership via SIWE before claiming.",
      };
    }

    return {
      claim: null,
      policy: effectivePolicy,
      canClaim: true,
    };
  }

  async requestClaim(playerId: PlayerId): Promise<WalletClaimRecord> {
    const walletStatus = this.walletService.getStatus(playerId);
    if (
      !walletStatus.verified ||
      !walletStatus.address ||
      walletStatus.chainId !== POLYGON_AMOY_CHAIN_ID
    ) {
      throw new ApiRouteError(
        403,
        "WALLET_NOT_VERIFIED",
        "A verified Polygon Amoy wallet is required before claiming starter POL",
      );
    }

    return this.withPlayerLock(playerId, async () => {
      // Per-player idempotency: always return existing claim operation if present
      const existing = this.store.getClaimByPlayer(playerId);
      if (existing) {
        return existing;
      }

      if (!this.policy.workerEnabled || !this.policy.organizerApproved) {
        throw new ApiRouteError(
          503,
          "DISTRIBUTION_DISABLED",
          "Starter POL allocation is disabled until organizer approval and funding gates are signed off",
        );
      }

      if (this.store.isPaused()) {
        throw new ApiRouteError(
          503,
          "DISTRIBUTION_PAUSED",
          "Starter POL distribution is temporarily paused",
        );
      }

      const activeClaims = this.store
        .listClaims()
        .filter((claim) => claim.status !== "FAILED");

      if (activeClaims.length >= this.policy.participantCap) {
        throw new ApiRouteError(
          409,
          "PARTICIPANT_CAP_REACHED",
          "Event participant allocation cap has been reached",
        );
      }

      const totalAllocatedWei = activeClaims.reduce(
        (sum, claim) => sum + BigInt(claim.amountWei),
        0n,
      );
      const nextAllocatedWei =
        totalAllocatedWei + BigInt(this.policy.allocationWei);
      if (nextAllocatedWei > BigInt(this.policy.globalAllocationCapWei)) {
        throw new ApiRouteError(
          409,
          "GLOBAL_FUNDING_CAP_REACHED",
          "Global POL allocation funding cap has been reached",
        );
      }

      const timestamp = this.now().toISOString();
      const claim: WalletClaimRecord = {
        operationId: `alloc_${randomUUID()}`,
        playerId,
        recipientAddress: walletStatus.address!,
        amountWei: this.policy.allocationWei,
        chainId: POLYGON_AMOY_CHAIN_ID,
        status: "QUEUED",
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      this.store.upsertClaim(claim);
      this.store.enqueue(claim.operationId);
      return claim;
    });
  }

  setPaused(
    actorId: PlayerId,
    paused: boolean,
    reason: string,
  ): { paused: boolean; audit: DistributionAuditRecord } {
    this.store.setPaused(paused);
    const audit: DistributionAuditRecord = {
      id: `audit_${randomUUID()}`,
      actorId,
      action: paused ? "pause" : "resume",
      target: "distribution_worker",
      reason,
      timestamp: this.now().toISOString(),
    };
    this.store.appendAudit(audit);
    return { paused: this.store.isPaused(), audit };
  }

  async reconcileClaim(
    actorId: PlayerId,
    operationId: string,
    reason: string,
  ): Promise<{ claim: WalletClaimRecord; audit: DistributionAuditRecord }> {
    const claim = await this.worker.reconcileOperation(operationId);
    const audit: DistributionAuditRecord = {
      id: `audit_${randomUUID()}`,
      actorId,
      action: "reconcile",
      target: operationId,
      reason,
      timestamp: this.now().toISOString(),
    };
    this.store.appendAudit(audit);
    return { claim, audit };
  }
}
