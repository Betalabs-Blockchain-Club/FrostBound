import { createPublicClient, decodeEventLog, http, parseAbi } from "viem";
import { polygonAmoy } from "viem/chains";

export interface RawAmoyTx {
  hash: string;
  from: string;
  to: string | null;
  valueWei: string;
  input: string;
}

export interface RawAmoyBlock {
  number: number;
  hash: string;
  parentHash: string;
  timestampIso: string;
  transactions: RawAmoyTx[];
}

export interface RawAmoyLog {
  address: string;
  topics: readonly `0x${string}`[];
  data: `0x${string}`;
}

export interface RawAmoyReceipt {
  transactionHash: string;
  status: "success" | "reverted";
  blockNumber: number;
  gasUsed: string;
  effectiveGasPriceWei: string;
  logs: RawAmoyLog[];
}

export interface AmoyRpcClient {
  getChainId?(): Promise<number>;
  getLatestBlockNumber(): Promise<number>;
  getBlockWithTransactions(blockNumber: number): Promise<RawAmoyBlock | null>;
  getTransactionReceipt(hash: string): Promise<RawAmoyReceipt | null>;
}

const PAYMENT_EVENT_ABI = parseAbi([
  "event PurchasePaymentReceived(bytes32 indexed purchaseReference, address indexed payer, address indexed recipient, uint256 amountWei)",
]);

export function decodePaymentReferenceFromLogs(logs: readonly RawAmoyLog[]): {
  paymentReference?: string;
  payer?: string;
  recipient?: string;
  amountWei?: string;
} {
  for (const log of logs) {
    if (log.topics.length === 0) continue;
    try {
      const decoded = decodeEventLog({
        abi: PAYMENT_EVENT_ABI,
        data: log.data,
        topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
      });
      if (decoded.eventName === "PurchasePaymentReceived") {
        return {
          paymentReference: decoded.args.purchaseReference.toLowerCase(),
          payer: decoded.args.payer,
          recipient: decoded.args.recipient,
          amountWei: decoded.args.amountWei.toString(),
        };
      }
    } catch {
      // Ignore non-matching logs
    }
  }
  return {};
}

export class ViemAmoyRpcClient implements AmoyRpcClient {
  private readonly client;

  constructor(rpcUrl: string, timeoutMs = 8_000) {
    this.client = createPublicClient({
      chain: polygonAmoy,
      transport: http(rpcUrl, { timeout: timeoutMs, retryCount: 1 }),
    });
  }

  async getChainId(): Promise<number> {
    return this.client.getChainId();
  }

  async getLatestBlockNumber(): Promise<number> {
    const blockNumber = await this.client.getBlockNumber();
    return Number(blockNumber);
  }

  async getBlockWithTransactions(
    blockNumber: number,
  ): Promise<RawAmoyBlock | null> {
    const block = await this.client.getBlock({
      blockNumber: BigInt(blockNumber),
      includeTransactions: true,
    });
    if (!block) return null;
    return {
      number: Number(block.number),
      hash: block.hash,
      parentHash: block.parentHash,
      timestampIso: new Date(Number(block.timestamp) * 1000).toISOString(),
      transactions: block.transactions.map((tx) => ({
        hash: tx.hash,
        from: tx.from,
        to: tx.to,
        valueWei: tx.value.toString(),
        input: tx.input,
      })),
    };
  }

  async getTransactionReceipt(hash: string): Promise<RawAmoyReceipt | null> {
    const receipt = await this.client.getTransactionReceipt({
      hash: hash as `0x${string}`,
    });
    if (!receipt) return null;
    return {
      transactionHash: receipt.transactionHash,
      status: receipt.status === "success" ? "success" : "reverted",
      blockNumber: Number(receipt.blockNumber),
      gasUsed: receipt.gasUsed.toString(),
      effectiveGasPriceWei: receipt.effectiveGasPrice.toString(),
      logs: receipt.logs.map((l) => ({
        address: l.address,
        topics: l.topics,
        data: l.data,
      })),
    };
  }
}

export class FailoverAmoyRpcClient implements AmoyRpcClient {
  primaryHealthy = true;
  fallbackHealthy = true;
  primaryFailures = 0;
  fallbackFailures = 0;
  lastUsed: "primary" | "fallback" = "primary";

  constructor(
    private readonly primary: AmoyRpcClient,
    private readonly fallback?: AmoyRpcClient | undefined,
  ) {}

  private async execute<T>(
    op: (client: AmoyRpcClient) => Promise<T>,
  ): Promise<T> {
    try {
      const result = await op(this.primary);
      this.primaryHealthy = true;
      this.lastUsed = "primary";
      return result;
    } catch (primaryError) {
      this.primaryHealthy = false;
      this.primaryFailures += 1;
      if (!this.fallback) {
        throw primaryError;
      }
      try {
        const result = await op(this.fallback);
        this.fallbackHealthy = true;
        this.lastUsed = "fallback";
        return result;
      } catch (fallbackError) {
        this.fallbackHealthy = false;
        this.fallbackFailures += 1;
        throw fallbackError;
      }
    }
  }

  getChainId(): Promise<number> {
    return this.execute((c) => {
      if (!c.getChainId) {
        throw new Error("RPC client does not expose getChainId");
      }
      return c.getChainId();
    });
  }

  getLatestBlockNumber(): Promise<number> {
    return this.execute((c) => c.getLatestBlockNumber());
  }

  getBlockWithTransactions(blockNumber: number): Promise<RawAmoyBlock | null> {
    return this.execute((c) => c.getBlockWithTransactions(blockNumber));
  }

  getTransactionReceipt(hash: string): Promise<RawAmoyReceipt | null> {
    return this.execute((c) => c.getTransactionReceipt(hash));
  }
}

/** Deterministic in-memory RPC provider for local development and tests. */
export class MockAmoyRpcClient implements AmoyRpcClient {
  readonly blocks = new Map<number, RawAmoyBlock>();
  readonly receipts = new Map<string, RawAmoyReceipt>();
  latestBlock = 0;
  chainId = 80002;
  failAllCalls = false;

  async getChainId(): Promise<number> {
    if (this.failAllCalls) throw new Error("Simulated RPC outage");
    return this.chainId;
  }

  addBlock(block: RawAmoyBlock, receipts: RawAmoyReceipt[] = []): void {
    this.blocks.set(block.number, block);
    if (block.number > this.latestBlock) {
      this.latestBlock = block.number;
    }
    for (const receipt of receipts) {
      this.receipts.set(receipt.transactionHash.toLowerCase(), receipt);
    }
  }

  async getLatestBlockNumber(): Promise<number> {
    if (this.failAllCalls) throw new Error("Simulated RPC outage");
    return this.latestBlock;
  }

  async getBlockWithTransactions(
    blockNumber: number,
  ): Promise<RawAmoyBlock | null> {
    if (this.failAllCalls) throw new Error("Simulated RPC outage");
    return this.blocks.get(blockNumber) ?? null;
  }

  async getTransactionReceipt(hash: string): Promise<RawAmoyReceipt | null> {
    if (this.failAllCalls) throw new Error("Simulated RPC outage");
    return this.receipts.get(hash.toLowerCase()) ?? null;
  }
}
