/**
 * What the API may do on chain through this interface: read. Sending is the
 * publisher's job alone (publisher.ts), with account 2's key.
 */
import {
  createPublicClient,
  fallback,
  getAddress,
  http,
  parseEventLogs,
  TransactionNotFoundError,
  TransactionReceiptNotFoundError,
  type Log,
  type PublicClient,
} from "viem";
import { polygonAmoy } from "viem/chains";
import { keccak256, toBytes } from "viem";
import { POLYGON_AMOY_CHAIN_ID, RECEIPT_ABI } from "@frostbound/contracts";
import type { ReceiptRow } from "./store.js";

export { RECEIPT_ABI };

const PAUSER_ROLE = keccak256(toBytes("PAUSER_ROLE"));

export interface MinedTransaction {
  success: boolean;
  blockNumber: number;
  blockHash: string;
  confirmations: number;
  from: string;
  to: string | null;
  /** Set for a transaction that created a contract. */
  contractAddress: string | null;
  chainId: number | null;
  gasUsed: bigint;
  effectiveGasPrice: bigint;
  logs: Log[];
}

export interface ReceiptChain {
  /** Throws unless this really is Polygon Amoy. */
  assertAmoy(): Promise<void>;
  getBlockNumber(): Promise<number>;
  /** Null if the chain has no such transaction (yet, or any more). */
  getTransaction(hash: string): Promise<MinedTransaction | null>;
  getCode(address: string): Promise<string | null>;
  isPaused(contract: string): Promise<boolean>;
  hasSubmitterRole(contract: string, account: string): Promise<boolean>;
  hasAdminRole(contract: string, account: string): Promise<boolean>;
  hasPauserRole(contract: string, account: string): Promise<boolean>;
}

/** One PurchaseRecorded or PurchaseRefunded event of a transaction. */
export interface DecodedEvent {
  logIndex: number;
  name: "PurchaseRecorded" | "PurchaseRefunded";
  /** The purchase ID, or for a refund the refund ID. */
  id: string;
  /** A refund's purchase. */
  purchaseId: string;
  playerReference: string;
  itemReference: string | null;
  snowflakes: bigint;
  at: bigint;
  schemaVersion: number;
}

/** The events `contract` emitted in `logs`, in log order. */
export function decodeEvents(logs: Log[], contract: string): DecodedEvent[] {
  const wanted = contract.toLowerCase();
  return parseEventLogs({ abi: RECEIPT_ABI, logs })
    .filter((log) => log.address.toLowerCase() === wanted)
    .flatMap((log): DecodedEvent[] => {
      if (log.logIndex === null) return [];
      if (log.eventName === "PurchaseRecorded")
        return [
          {
            logIndex: log.logIndex,
            name: log.eventName,
            id: log.args.purchaseId,
            purchaseId: log.args.purchaseId,
            playerReference: log.args.playerReference,
            itemReference: log.args.itemReference,
            snowflakes: log.args.snowflakesSpent,
            at: log.args.purchasedAt,
            schemaVersion: log.args.schemaVersion,
          },
        ];
      if (log.eventName === "PurchaseRefunded")
        return [
          {
            logIndex: log.logIndex,
            name: log.eventName,
            id: log.args.refundId,
            purchaseId: log.args.purchaseId,
            playerReference: log.args.playerReference,
            itemReference: null,
            snowflakes: log.args.snowflakesRefunded,
            at: log.args.refundedAt,
            schemaVersion: log.args.schemaVersion,
          },
        ];
      return [];
    });
}

/** Whether `event` is exactly the event `row` should have produced. */
export function eventMatches(event: DecodedEvent, row: ReceiptRow): boolean {
  const same = (a: string | null, b: string | null) =>
    (a ?? "").toLowerCase() === (b ?? "").toLowerCase();
  const refund = row.kind === "refund";
  return (
    event.name === (refund ? "PurchaseRefunded" : "PurchaseRecorded") &&
    same(event.id, row.id) &&
    same(event.purchaseId, refund ? row.parentId : row.id) &&
    same(event.playerReference, row.playerReference) &&
    (refund || same(event.itemReference, row.itemReference)) &&
    event.snowflakes === BigInt(row.snowflakes) &&
    event.at === BigInt(Math.floor(row.occurredAt.getTime() / 1000)) &&
    event.schemaVersion === row.schemaVersion
  );
}

export function createAmoyClient(rpcUrls: string[]): PublicClient {
  return createPublicClient({
    chain: polygonAmoy,
    transport: fallback(rpcUrls.map((url) => http(url, { timeout: 10_000 }))),
  });
}

const ADMIN_ROLE = `0x${"00".repeat(32)}` as const;

export class ViemReceiptChain implements ReceiptChain {
  constructor(private readonly client: PublicClient) {}

  async assertAmoy(): Promise<void> {
    const id = await this.client.getChainId();
    if (id !== POLYGON_AMOY_CHAIN_ID)
      throw new Error(`RPC is on chain ${id}, not Polygon Amoy`);
  }

  async getBlockNumber() {
    return Number(await this.client.getBlockNumber({ cacheTime: 0 }));
  }

  async getTransaction(hash: string): Promise<MinedTransaction | null> {
    try {
      const receipt = await this.client.getTransactionReceipt({
        hash: hash as `0x${string}`,
      });
      const [head, tx] = await Promise.all([
        this.client.getBlockNumber({ cacheTime: 0 }),
        this.client
          .getTransaction({ hash: hash as `0x${string}` })
          .catch((error) => {
            if (error instanceof TransactionNotFoundError) return null;
            throw error;
          }),
      ]);
      return {
        success: receipt.status === "success",
        blockNumber: Number(receipt.blockNumber),
        blockHash: receipt.blockHash,
        confirmations: Number(head - receipt.blockNumber) + 1,
        from: receipt.from,
        to: receipt.to,
        contractAddress: receipt.contractAddress ?? null,
        chainId:
          tx && "chainId" in tx && tx.chainId ? Number(tx.chainId) : null,
        gasUsed: receipt.gasUsed,
        effectiveGasPrice: receipt.effectiveGasPrice,
        logs: receipt.logs,
      };
    } catch (error) {
      if (error instanceof TransactionReceiptNotFoundError) return null;
      throw error;
    }
  }

  async getCode(address: string) {
    const code = await this.client.getCode({ address: getAddress(address) });
    return code && code !== "0x" ? code : null;
  }

  isPaused(contract: string) {
    return this.client.readContract({
      address: getAddress(contract),
      abi: RECEIPT_ABI,
      functionName: "paused",
    });
  }

  async hasSubmitterRole(contract: string, account: string) {
    const address = getAddress(contract);
    const role = await this.client.readContract({
      address,
      abi: RECEIPT_ABI,
      functionName: "SUBMITTER_ROLE",
    });
    return this.client.readContract({
      address,
      abi: RECEIPT_ABI,
      functionName: "hasRole",
      args: [role, getAddress(account)],
    });
  }

  hasPauserRole(contract: string, account: string) {
    return this.client.readContract({
      address: getAddress(contract),
      abi: RECEIPT_ABI,
      functionName: "hasRole",
      args: [PAUSER_ROLE, getAddress(account)],
    });
  }

  hasAdminRole(contract: string, account: string) {
    return this.client.readContract({
      address: getAddress(contract),
      abi: RECEIPT_ABI,
      functionName: "hasRole",
      args: [ADMIN_ROLE, getAddress(account)],
    });
  }
}
