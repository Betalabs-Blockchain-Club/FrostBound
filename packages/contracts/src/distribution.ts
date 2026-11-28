import { isValidWei, type ISODateTime, type PlayerId } from "./index.js";
import { isValidEvmAddress, POLYGON_AMOY_CHAIN_ID } from "./wallet.js";

/** Planning proposal only; remains unconfirmed until organizer sign-off. */
export const PROPOSED_STARTER_ALLOCATION_WEI = "1000000000000000" as const;

export type AllocationClaimStatus =
  | "NOT_STARTED"
  | "ELIGIBLE"
  | "QUEUED"
  | "SUBMITTED"
  | "CONFIRMING"
  | "CONFIRMED"
  | "FAILED"
  | "RECONCILIATION_REQUIRED";

export interface AllocationPolicyConfig {
  workerEnabled: boolean;
  organizerApproved: boolean;
  paused: boolean;
  allocationWei: string;
  participantCap: number;
  globalAllocationCapWei: string;
  eventWalletAddress: string;
  chainId: typeof POLYGON_AMOY_CHAIN_ID;
  note: string;
}

export interface WalletClaimRecord {
  operationId: string;
  playerId: PlayerId;
  recipientAddress: string;
  amountWei: string;
  chainId: typeof POLYGON_AMOY_CHAIN_ID;
  status: AllocationClaimStatus;
  signerNonce?: number;
  transactionHash?: string;
  blockNumber?: number;
  gasUsed?: string;
  effectiveGasPriceWei?: string;
  lastError?: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  confirmedAt?: ISODateTime;
}

export interface ClaimStatusResponse {
  claim: WalletClaimRecord | null;
  policy: AllocationPolicyConfig;
  canClaim: boolean;
  reason?: string;
}

export interface DistributionAuditRecord {
  id: string;
  actorId: PlayerId;
  action: "pause" | "resume" | "reconcile";
  target: string;
  reason: string;
  timestamp: ISODateTime;
}

export function validateAllocationConfig(config: AllocationPolicyConfig): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (config.chainId !== POLYGON_AMOY_CHAIN_ID) {
    errors.push(`chainId must be ${POLYGON_AMOY_CHAIN_ID}`);
  }
  if (!isValidWei(config.allocationWei)) {
    errors.push("allocationWei must be an integer wei string");
  }
  if (!isValidWei(config.globalAllocationCapWei)) {
    errors.push("globalAllocationCapWei must be an integer wei string");
  }
  if (!Number.isInteger(config.participantCap) || config.participantCap < 0) {
    errors.push("participantCap must be a non-negative integer");
  }

  if (config.workerEnabled) {
    if (!config.organizerApproved) {
      errors.push(
        "workerEnabled cannot be true before organizerApproved is signed off",
      );
    }
    if (BigInt(config.allocationWei) <= 0n) {
      errors.push("allocationWei must be > 0 when workerEnabled is true");
    }
    if (config.participantCap <= 0) {
      errors.push("participantCap must be > 0 when workerEnabled is true");
    }
    if (!isValidEvmAddress(config.eventWalletAddress)) {
      errors.push(
        "eventWalletAddress must be a valid EVM address when workerEnabled is true",
      );
    }
    if (BigInt(config.globalAllocationCapWei) < BigInt(config.allocationWei)) {
      errors.push(
        "globalAllocationCapWei must cover at least one allocationWei",
      );
    }
  }

  return { valid: errors.length === 0, errors };
}
