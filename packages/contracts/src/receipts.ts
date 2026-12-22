/** A player's purchases and their public receipts on Polygon Amoy. */
import { encodeFunctionData, parseAbi } from "viem";

/** The most purchases one transaction may record; the contract enforces it. */
export const MAX_RECEIPTS_PER_TRANSACTION = 10;
/** Blocks on top of a receipt's block before it counts as confirmed. */
export const DEFAULT_RECEIPT_CONFIRMATIONS = 5;
export const AMOY_EXPLORER = "https://amoy.polygonscan.com";

/** The parts of FrostBoundPurchaseReceipt that FrostBound itself uses. */
export const RECEIPT_ABI = parseAbi([
  "struct PurchaseInput { bytes32 purchaseId; bytes32 playerReference; bytes32 itemReference; uint256 snowflakesSpent; uint64 purchasedAt; uint16 schemaVersion; }",
  "function recordPurchases(PurchaseInput[] purchases)",
  "function recordPurchase(bytes32 purchaseId, bytes32 playerReference, bytes32 itemReference, uint256 snowflakesSpent, uint64 purchasedAt, uint16 schemaVersion)",
  "function recordRefund(bytes32 refundId, bytes32 purchaseId, bytes32 playerReference, uint256 snowflakesRefunded, uint64 refundedAt, uint16 schemaVersion)",
  "function recordedAt(bytes32 id) view returns (uint256)",
  "function paused() view returns (bool)",
  "function hasRole(bytes32 role, address account) view returns (bool)",
  "function defaultAdmin() view returns (address)",
  "function SUBMITTER_ROLE() view returns (bytes32)",
  "event PurchaseRecorded(bytes32 indexed purchaseId, bytes32 indexed playerReference, bytes32 indexed itemReference, uint256 snowflakesSpent, uint64 purchasedAt, uint16 schemaVersion)",
  "event PurchaseRefunded(bytes32 indexed refundId, bytes32 indexed purchaseId, bytes32 indexed playerReference, uint256 snowflakesRefunded, uint64 refundedAt, uint16 schemaVersion)",
]);

/** What an administrator publishes: the arguments of one event. */
export interface PendingReceipt {
  receiptId: string;
  kind: "purchase" | "refund";
  itemId: string;
  itemName: string;
  snowflakes: number;
  /** Unix seconds. */
  at: number;
  playerReference: string;
  itemReference: string;
  /** A refund's purchase. */
  parentId: string | null;
  schemaVersion: number;
  createdAt: string;
  /** Why it cannot be published yet, if so. */
  blocked: string | null;
}

/** The one contract call that publishes these receipts. */
export function publishCall(receipts: PendingReceipt[]): {
  functionName: "recordPurchases" | "recordRefund";
  args: readonly unknown[];
  data: `0x${string}`;
} {
  const first = receipts[0];
  if (!first) throw new Error("Choose at least one receipt");
  if (first.kind === "refund") {
    if (receipts.length !== 1)
      throw new Error("A refund is published on its own");
    const args = [
      first.receiptId as `0x${string}`,
      first.parentId as `0x${string}`,
      first.playerReference as `0x${string}`,
      BigInt(first.snowflakes),
      BigInt(first.at),
      first.schemaVersion,
    ] as const;
    return {
      functionName: "recordRefund",
      args,
      data: encodeFunctionData({
        abi: RECEIPT_ABI,
        functionName: "recordRefund",
        args,
      }),
    };
  }
  if (receipts.length > MAX_RECEIPTS_PER_TRANSACTION)
    throw new Error(
      `At most ${MAX_RECEIPTS_PER_TRANSACTION} purchases fit in one transaction`,
    );
  if (receipts.some((r) => r.kind !== "purchase"))
    throw new Error("A refund is published on its own");
  if (new Set(receipts.map((r) => r.receiptId)).size !== receipts.length)
    throw new Error("A receipt was chosen twice");
  const purchases = receipts.map((r) => ({
    purchaseId: r.receiptId as `0x${string}`,
    playerReference: r.playerReference as `0x${string}`,
    itemReference: r.itemReference as `0x${string}`,
    snowflakesSpent: BigInt(r.snowflakes),
    purchasedAt: BigInt(r.at),
    schemaVersion: r.schemaVersion,
  }));
  return {
    functionName: "recordPurchases",
    args: [purchases],
    data: encodeFunctionData({
      abi: RECEIPT_ABI,
      functionName: "recordPurchases",
      args: [purchases],
    }),
  };
}

/** A transaction an administrator published, and how far it has got. */
export interface PublishedTransaction {
  transactionHash: string;
  transactionUrl: string;
  status: "confirming" | "confirmed" | "failed" | "dropped";
  blockNumber: number | null;
  confirmations: number | null;
  receiptCount: number;
  sender: string;
  submittedAt: string;
  confirmedAt: string | null;
  lastError: string | null;
}

export interface ContractDeployment {
  address: string;
  addressUrl: string;
  transactionHash: string;
  transactionUrl: string;
  deployer: string;
  blockNumber: number;
  deployedAt: string;
}

/** The administrator's view of receipts and the contract they go to. */
/** The automated publisher (account 2); it holds SUBMITTER_ROLE only. */
export interface PublisherStatus {
  address: string;
  /** True when the server holds the key and publishes by itself. */
  enabled: boolean;
  /** Why it is not running: its own switch, or recording being off. */
  state: "running" | "switched_off" | "recording_off";
  /** Null until a pass has been able to ask the chain. */
  isSubmitter: boolean | null;
  lastRunAt: string | null;
  lastPublishedAt: string | null;
  lastError: string | null;
  inFlight: string | null;
}

export interface ChainOverview {
  enabled: boolean;
  /** Null when receipts are published by hand from MetaMask. */
  publisher: PublisherStatus | null;
  /** Account 1: the only wallet a deployment may be made from. Null if unset. */
  expectedAdmin: string | null;
  chainId: 80002;
  /** Read-only access to Polygon Amoy is configured on the server. */
  rpcConfigured: boolean;
  confirmationsRequired: number;
  maxPerTransaction: number;
  /** Where the address came from: pinned in the environment or deployed here. */
  contractSource: "environment" | "deployment" | null;
  contractAddress: string | null;
  contractUrl: string | null;
  deployment: ContractDeployment | null;
  /** Null if the server could not ask the chain. */
  paused: boolean | null;
  pending: PendingReceipt[];
  pendingTotal: number;
  transactions: PublishedTransaction[];
  counts: Record<string, number>;
}

/** The creation transaction of a contract the administrator deployed. */
export interface RecordDeploymentRequest {
  transactionHash: string;
}

export interface SubmitTransactionRequest {
  transactionHash: string;
}

/** `pending` covers everything before the required confirmations. */
export type ReceiptStatus = "pending" | "confirmed" | "failed";

export interface OnChainReceipt {
  receiptId: string;
  status: ReceiptStatus;
  transactionHash: string | null;
  transactionUrl: string | null;
  contractAddress: string | null;
  contractUrl: string | null;
  blockNumber: number | null;
  /** Which log of the transaction is this receipt's event. */
  logIndex: number | null;
  confirmedAt: string | null;
  /** The arguments of the event this receipt is, or will be, on chain. */
  event: {
    name: "PurchaseRecorded" | "PurchaseRefunded";
    purchaseId: string;
    refundId: string | null;
    playerReference: string;
    itemReference: string | null;
    snowflakes: number;
    /** Unix seconds. */
    at: number;
    schemaVersion: number;
  };
}

export interface PurchaseHistoryEntry {
  id: string;
  itemId: string;
  itemName: string;
  snowflakes: number;
  purchasedAt: string;
  /** Null for a purchase made while receipts were switched off. */
  receipt: OnChainReceipt | null;
  refund: {
    snowflakes: number;
    refundedAt: string;
    receipt: OnChainReceipt | null;
  } | null;
}

export interface PurchaseHistory {
  /** Whether new purchases get a receipt. */
  enabled: boolean;
  chainId: 80002;
  entries: PurchaseHistoryEntry[];
}

export interface ReceiptVerification {
  /** True only if the chain holds exactly this receipt, confirmed. */
  verified: boolean;
  message: string;
  checkedAt: string;
}
