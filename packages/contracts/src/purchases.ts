import type { ISODateTime, ItemId, PlayerId } from "./index.js";
import type { POLYGON_AMOY_CHAIN_ID } from "./wallet.js";

export type PurchaseLifecycleStatus =
  | "QUOTE_CREATED"
  | "AWAITING_WALLET_SIGNATURE"
  | "SUBMITTED"
  | "PENDING_CONFIRMATION"
  | "CONFIRMED"
  | "VERIFYING"
  | "FULFILLED"
  | "REVERTED"
  | "EXPIRED"
  | "UNMATCHED"
  | "RECONCILIATION_REQUIRED"
  | "MANUAL_REVIEW";

export interface PurchaseRecord {
  id: string;
  quoteId: string;
  playerId: PlayerId;
  itemId: ItemId;
  walletAddress: string;
  recipientAddress: string;
  amountWei: string;
  chainId: typeof POLYGON_AMOY_CHAIN_ID;
  paymentReference: string;
  hintedTransactionHash?: string;
  verifiedTransactionHash?: string;
  blockNumber?: number;
  status: PurchaseLifecycleStatus;
  leaderboardPointsAwarded: 0;
  failureReason?: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  fulfilledAt?: ISODateTime;
}

export interface SubmitTransactionHintRequest {
  quoteId: string;
  transactionHash: string;
}

export interface OnChainPaymentObservation {
  hash: string;
  chainId: number;
  receiptStatus: "success" | "reverted" | "pending";
  confirmations: number;
  blockNumber?: number;
  blockTimestamp?: ISODateTime;
  from: string;
  to: string;
  valueWei: string;
  /** Extracted from PurchasePaymentReceived event or verified calldata. */
  paymentReference?: string;
  eventRecipient?: string;
  eventPayer?: string;
  eventAmountWei?: string;
}

export interface OwnedItemGrant {
  itemId: ItemId;
  quantity: number;
  sourcePurchaseId: string;
  grantedAt: ISODateTime;
  leaderboardPointsAwarded: 0;
}

export function isValidTxHash(hash: string): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(hash);
}

export function assertZeroPurchasePoints(pointsAwarded: number): void {
  if (pointsAwarded !== 0) {
    throw new Error("Paid purchases must award exactly 0 leaderboard points");
  }
}

export function validateSubmitHashHint(
  payload: unknown,
):
  | { valid: true; data: SubmitTransactionHintRequest }
  | { valid: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, error: "Request body must be a JSON object" };
  }
  const record = payload as Record<string, unknown>;
  if (
    "status" in record ||
    "fulfilled" in record ||
    "pointsAwarded" in record
  ) {
    return {
      valid: false,
      error: "Fulfillment status is server-authoritative",
    };
  }
  if (typeof record.quoteId !== "string" || record.quoteId.trim().length < 4) {
    return { valid: false, error: "quoteId is required" };
  }
  if (
    typeof record.transactionHash !== "string" ||
    !isValidTxHash(record.transactionHash)
  ) {
    return {
      valid: false,
      error: "transactionHash must be a valid 32-byte hex hash",
    };
  }
  return {
    valid: true,
    data: {
      quoteId: record.quoteId.trim(),
      transactionHash: record.transactionHash.toLowerCase(),
    },
  };
}
