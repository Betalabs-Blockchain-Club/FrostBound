import {
  isValidWei,
  type ChainTransaction,
  type ISODateTime,
  type PlayerId,
} from "./index.js";

export const POLYGON_AMOY_CHAIN_ID_NUM = 80002 as const;
export const AMOY_EXPLORER_TX_BASE_URL =
  "https://amoy.polygonscan.com/tx/" as const;

export type GameFulfillmentState =
  | "awaiting_verification"
  | "verifying"
  | "fulfilled"
  | "failed"
  | "unmatched"
  | "reconciliation_required";

export interface NormalizedChainTransaction extends ChainTransaction {
  chainId: typeof POLYGON_AMOY_CHAIN_ID_NUM;
  blockNumber: number;
  blockHash: string;
  blockTimestamp: ISODateTime;
  from: string;
  to: string;
  valueWei: string;
  gasUsed: string;
  effectiveGasPriceWei: string;
  gasFeeWei: string;
  fulfillmentState: GameFulfillmentState;
  paymentReference?: string;
  relatedOperationId?: string;
  playerId?: PlayerId;
  itemName?: string;
  explorerUrl: string;
  updatedAt: ISODateTime;
}

/**
 * Privacy-safe public event feed projection.
 * Excludes playerId, email, and any personal identity associations.
 */
export interface PublicObservatoryTransaction {
  hash: string;
  chainId: typeof POLYGON_AMOY_CHAIN_ID_NUM;
  status: ChainTransaction["status"];
  fulfillmentState: GameFulfillmentState;
  blockNumber: number;
  blockTimestamp: ISODateTime;
  valueWei: string;
  gasFeeWei: string;
  purpose: ChainTransaction["purpose"];
  explorerUrl: string;
}

export interface IndexerCheckpoint {
  chainId: typeof POLYGON_AMOY_CHAIN_ID_NUM;
  lastProcessedBlock: number;
  lastProcessedBlockHash: string;
  latestChainBlock: number;
  lagBlocks: number;
  updatedAt: ISODateTime;
}

export interface IndexerHealthStatus {
  enabled: boolean;
  checkpoint: IndexerCheckpoint;
  primaryRpcHealthy: boolean;
  fallbackRpcHealthy: boolean;
  activeRpc: "primary" | "fallback" | "fixture";
  indexedTransactionCount: number;
}

export function calculateGasFeeWei(
  gasUsed: string,
  effectiveGasPriceWei: string,
): string {
  if (!isValidWei(gasUsed) || !isValidWei(effectiveGasPriceWei)) {
    throw new Error("gasUsed and effectiveGasPriceWei must be integer wei");
  }
  return (BigInt(gasUsed) * BigInt(effectiveGasPriceWei)).toString();
}

export function buildAmoyExplorerUrl(hash: string): string {
  return `${AMOY_EXPLORER_TX_BASE_URL}${hash.toLowerCase()}`;
}

export function toPublicObservatoryTransaction(
  tx: NormalizedChainTransaction,
): PublicObservatoryTransaction {
  return {
    hash: tx.hash,
    chainId: tx.chainId,
    status: tx.status,
    fulfillmentState: tx.fulfillmentState,
    blockNumber: tx.blockNumber,
    blockTimestamp: tx.blockTimestamp,
    valueWei: tx.valueWei,
    gasFeeWei: tx.gasFeeWei,
    purpose: tx.purpose,
    explorerUrl: tx.explorerUrl,
  };
}

export const observatoryFixtures: readonly NormalizedChainTransaction[] = [
  {
    hash: `0x${"1".repeat(64)}`,
    chainId: 80002,
    status: "confirmed",
    fulfillmentState: "fulfilled",
    blockNumber: 15200101,
    blockHash: `0x${"a".repeat(64)}`,
    blockTimestamp: "2026-11-24T10:15:00.000Z",
    from: "0x9999999999999999999999999999999999999999",
    to: "0x1111111111111111111111111111111111111111",
    valueWei: "1000000000000000",
    gasUsed: "21000",
    effectiveGasPriceWei: "30000000000",
    gasFeeWei: "630000000000000",
    purpose: "allocation",
    relatedOperationId: "alloc_fixture_01",
    playerId: "player_example_01",
    explorerUrl: buildAmoyExplorerUrl(`0x${"1".repeat(64)}`),
    createdAt: "2026-11-24T10:15:00.000Z",
    updatedAt: "2026-11-24T10:15:06.000Z",
  },
  {
    hash: `0x${"2".repeat(64)}`,
    chainId: 80002,
    status: "confirmed",
    fulfillmentState: "fulfilled",
    blockNumber: 15200112,
    blockHash: `0x${"b".repeat(64)}`,
    blockTimestamp: "2026-11-24T10:18:00.000Z",
    from: "0x1111111111111111111111111111111111111111",
    to: "0x8888888888888888888888888888888888888888",
    valueWei: "15000000000000000",
    gasUsed: "52400",
    effectiveGasPriceWei: "31000000000",
    gasFeeWei: "1624400000000000",
    purpose: "purchase",
    paymentReference: `0x${"f".repeat(64)}`,
    relatedOperationId: "pur_fixture_01",
    playerId: "player_example_01",
    itemName: "Pine Wreath",
    explorerUrl: buildAmoyExplorerUrl(`0x${"2".repeat(64)}`),
    createdAt: "2026-11-24T10:18:00.000Z",
    updatedAt: "2026-11-24T10:18:10.000Z",
  },
  {
    hash: `0x${"3".repeat(64)}`,
    chainId: 80002,
    status: "pending",
    fulfillmentState: "awaiting_verification",
    blockNumber: 15200120,
    blockHash: `0x${"c".repeat(64)}`,
    blockTimestamp: "2026-11-24T10:21:00.000Z",
    from: "0x2222222222222222222222222222222222222222",
    to: "0x8888888888888888888888888888888888888888",
    valueWei: "5000000000000000",
    gasUsed: "51000",
    effectiveGasPriceWei: "30000000000",
    gasFeeWei: "1530000000000000",
    purpose: "purchase",
    paymentReference: `0x${"e".repeat(64)}`,
    relatedOperationId: "pur_fixture_02",
    playerId: "player_example_02",
    itemName: "Snowflake Ornament",
    explorerUrl: buildAmoyExplorerUrl(`0x${"3".repeat(64)}`),
    createdAt: "2026-11-24T10:21:00.000Z",
    updatedAt: "2026-11-24T10:21:00.000Z",
  },
];

/**
 * The Observatory's public feed: FrostBound's own purchase-receipt
 * transactions on Polygon Amoy, read from the receipt publisher's records.
 * It carries no player, email, wallet or item information.
 */
export type CommunityTransactionStatus = "pending" | "confirmed" | "failed";

/** The only event types FrostBound records on chain today. */
export type CommunityEventType = "purchase_receipts";

export interface CommunityTransaction {
  hash: string;
  chainId: typeof POLYGON_AMOY_CHAIN_ID_NUM;
  networkName: "Polygon Amoy Testnet";
  eventType: CommunityEventType;
  /** What was recorded, in public terms. */
  description: string;
  status: CommunityTransactionStatus;
  /** When FrostBound sent the transaction. */
  submittedAt: ISODateTime;
  /** Set once the chain has confirmed it. */
  confirmedAt: ISODateTime | null;
  /** Set once the transaction is in a block. */
  blockNumber: number | null;
  purchaseReceipts: number;
  refundReceipts: number;
  /** Snowflakes in the purchases this transaction records. */
  snowflakesRecorded: number;
  explorerUrl: string;
}

export interface CommunityFeed {
  items: CommunityTransaction[];
  nextCursor: string | null;
  /** False when the receipt records cannot be read (no database). */
  available: boolean;
  /** True while purchase receipts are being recorded. */
  recording: boolean;
}
