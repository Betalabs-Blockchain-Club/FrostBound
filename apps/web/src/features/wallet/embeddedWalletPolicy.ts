import { encodeFunctionData, getAddress, parseAbi } from "viem";

const PAYMENT_ROUTER_ABI = parseAbi([
  "function payForQuote(bytes32 purchaseReference) payable",
]);

export type WalletProvisioningDecision =
  | { kind: "reuse-bound"; address: string }
  | { kind: "bind-existing"; address: string; source: "embedded" | "linked" }
  | { kind: "create" }
  | { kind: "wait-for-existing" };

export function chooseWalletProvisioningAction(input: {
  verifiedAddress: string | null;
  embeddedAddress: string | null;
  linkedAddress: string | null;
  hasLinkedWallet: boolean;
}): WalletProvisioningDecision {
  if (input.verifiedAddress) {
    return { kind: "reuse-bound", address: input.verifiedAddress };
  }
  if (input.embeddedAddress) {
    return {
      kind: "bind-existing",
      address: input.embeddedAddress,
      source: "embedded",
    };
  }
  if (input.linkedAddress) {
    return {
      kind: "bind-existing",
      address: input.linkedAddress,
      source: "linked",
    };
  }
  return input.hasLinkedWallet
    ? { kind: "wait-for-existing" }
    : { kind: "create" };
}

export function formatPolBalance(wei: bigint): string {
  const scale = 10n ** 18n;
  const fraction = ((wei % scale) / 10n ** 14n)
    .toString()
    .padStart(4, "0")
    .replace(/0+$/, "");
  return fraction
    ? `${(wei / scale).toString()}.${fraction}`
    : (wei / scale).toString();
}

export function assertApprovedSponsoredPurchase(input: {
  intent: {
    purpose: string;
    quoteId: string;
    walletAddress: string;
    to: string;
    data: `0x${string}`;
    valueWei: string;
    chainId: number;
    expiresAt: string;
  };
  quote: {
    id: string;
    walletAddress: string;
    amountWei: string;
    paymentReference: string;
    expiresAt: string;
  };
  walletAddress: string;
  routerAddress: string;
  now?: number;
}): void {
  const { intent, quote } = input;
  const now = input.now ?? Date.now();
  const intentExpiry = Date.parse(intent.expiresAt);
  const quoteExpiry = Date.parse(quote.expiresAt);
  if (
    intent.purpose !== "purchase_quote" ||
    intent.quoteId !== quote.id ||
    intent.chainId !== 80002 ||
    intent.valueWei !== quote.amountWei ||
    !Number.isFinite(intentExpiry) ||
    intentExpiry <= now ||
    intent.expiresAt !== quote.expiresAt ||
    !Number.isFinite(quoteExpiry) ||
    quoteExpiry <= now ||
    !sameAddress(intent.walletAddress, input.walletAddress) ||
    !sameAddress(intent.walletAddress, quote.walletAddress) ||
    !sameAddress(intent.to, input.routerAddress)
  ) {
    throw new Error("Sponsored transaction does not match the approved quote");
  }

  const expectedData = encodePaymentCall(quote.paymentReference);
  if (intent.data.toLowerCase() !== expectedData.toLowerCase()) {
    throw new Error("Sponsored transaction call data does not match the quote");
  }
}

function sameAddress(left: string, right: string): boolean {
  try {
    return getAddress(left) === getAddress(right);
  } catch {
    return false;
  }
}

function encodePaymentCall(reference: string): `0x${string}` {
  if (!/^0x[0-9a-fA-F]{64}$/.test(reference)) {
    throw new Error("Purchase reference is invalid");
  }
  return encodeFunctionData({
    abi: PAYMENT_ROUTER_ABI,
    functionName: "payForQuote",
    args: [reference as `0x${string}`],
  });
}
