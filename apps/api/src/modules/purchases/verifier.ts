import {
  POLYGON_AMOY_CHAIN_ID,
  type AuthoritativePurchaseQuote,
  type OnChainPaymentObservation,
  type PurchaseLifecycleStatus,
} from "@frostbound/contracts";

export interface PaymentVerificationPolicy {
  minConfirmations: number;
  routerAddress?: string | undefined;
}

export type PaymentVerificationOutcome =
  | { verified: true }
  | {
      verified: false;
      nextStatus: PurchaseLifecycleStatus;
      reason: string;
    };

export function verifyObservedPaymentAgainstQuote(
  quote: AuthoritativePurchaseQuote,
  observation: OnChainPaymentObservation,
  consumedHashes: ReadonlySet<string>,
  consumedReferences: ReadonlySet<string>,
  policy: PaymentVerificationPolicy = { minConfirmations: 2 },
): PaymentVerificationOutcome {
  if (observation.chainId !== POLYGON_AMOY_CHAIN_ID) {
    return {
      verified: false,
      nextStatus: "UNMATCHED",
      reason: `Wrong chainId ${observation.chainId}; expected Polygon Amoy (${POLYGON_AMOY_CHAIN_ID})`,
    };
  }

  if (observation.receiptStatus === "pending") {
    return {
      verified: false,
      nextStatus: "PENDING_CONFIRMATION",
      reason: "Transaction is still pending confirmation",
    };
  }

  if (observation.receiptStatus === "reverted") {
    return {
      verified: false,
      nextStatus: "REVERTED",
      reason: "On-chain transaction reverted",
    };
  }

  if (observation.confirmations < policy.minConfirmations) {
    return {
      verified: false,
      nextStatus: "PENDING_CONFIRMATION",
      reason: `Awaiting ${policy.minConfirmations} confirmations (observed ${observation.confirmations})`,
    };
  }

  // Native POL transfer matching by amount/time alone is never sufficient proof.
  if (!observation.paymentReference) {
    return {
      verified: false,
      nextStatus: "UNMATCHED",
      reason:
        "Missing verified purchaseReference event/metadata; amount-only transfers cannot auto-fulfill",
    };
  }

  if (
    observation.paymentReference.toLowerCase() !==
    quote.paymentReference.toLowerCase()
  ) {
    return {
      verified: false,
      nextStatus: "UNMATCHED",
      reason: "Observed purchaseReference does not match quote reference",
    };
  }

  const normalizedHash = observation.hash.toLowerCase();
  if (consumedHashes.has(normalizedHash)) {
    return {
      verified: false,
      nextStatus: "MANUAL_REVIEW",
      reason: "Transaction hash has already been used for another purchase",
    };
  }

  if (consumedReferences.has(quote.paymentReference.toLowerCase())) {
    return {
      verified: false,
      nextStatus: "MANUAL_REVIEW",
      reason: "Purchase reference has already been consumed",
    };
  }

  const observedPayer = (
    observation.eventPayer ?? observation.from
  ).toLowerCase();
  if (observedPayer !== quote.walletAddress.toLowerCase()) {
    return {
      verified: false,
      nextStatus: "UNMATCHED",
      reason:
        "Transaction sender does not match the player's SIWE-verified wallet",
    };
  }

  const observedRecipient = (
    observation.eventRecipient ?? observation.to
  ).toLowerCase();
  if (observedRecipient !== quote.recipientAddress.toLowerCase()) {
    return {
      verified: false,
      nextStatus: "UNMATCHED",
      reason: "Payment recipient does not match approved event wallet",
    };
  }

  if (
    policy.routerAddress &&
    observation.to.toLowerCase() !== policy.routerAddress.toLowerCase()
  ) {
    return {
      verified: false,
      nextStatus: "UNMATCHED",
      reason:
        "Transaction did not target the approved FrostBoundPaymentRouter contract",
    };
  }

  const observedAmount = BigInt(
    observation.eventAmountWei ?? observation.valueWei,
  );
  if (observedAmount !== BigInt(quote.amountWei)) {
    return {
      verified: false,
      nextStatus: "UNMATCHED",
      reason: `Payment amount ${observedAmount.toString()} wei does not equal quoted ${quote.amountWei} wei`,
    };
  }

  const observedTimeMs = observation.blockTimestamp
    ? new Date(observation.blockTimestamp).getTime()
    : Date.now();
  if (observedTimeMs > new Date(quote.expiresAt).getTime()) {
    return {
      verified: false,
      nextStatus: "EXPIRED",
      reason: "Payment arrived after quote expiration; requires manual review",
    };
  }

  return { verified: true };
}
