import {
  buildAmoyExplorerUrl,
  calculateGasFeeWei,
  observatoryFixtures,
  POLYGON_AMOY_CHAIN_ID_NUM,
  type IndexerHealthStatus,
  type NormalizedChainTransaction,
} from "@frostbound/contracts";
import {
  decodePaymentReferenceFromLogs,
  FailoverAmoyRpcClient,
  type AmoyRpcClient,
  type RawAmoyBlock,
} from "./rpc.js";
import { InMemoryIndexerStore, type DurableIndexerStore } from "./store.js";

export interface ChainIndexerConfig {
  enabled?: boolean | undefined;
  eventWalletAddress?: string | undefined;
  paymentRouterAddress?: string | undefined;
  minConfirmations?: number | undefined;
  reorgLookbackBlocks?: number | undefined;
  startBlock?: number | undefined;
}

export interface AssociationHint {
  purpose: NormalizedChainTransaction["purpose"];
  fulfillmentState?: NormalizedChainTransaction["fulfillmentState"];
  relatedOperationId?: string;
  playerId?: string;
  itemName?: string;
}

export type TransactionAssociator = (
  tx: NormalizedChainTransaction,
) => AssociationHint | undefined;

export class ChainIndexerService {
  private readonly enabled: boolean;
  private readonly watchedAddresses: Set<string>;
  private readonly eventWalletLower: string;
  private readonly minConfirmations: number;
  private readonly reorgLookbackBlocks: number;

  constructor(
    private readonly rpc: AmoyRpcClient,
    readonly store: DurableIndexerStore = new InMemoryIndexerStore(),
    private readonly config: ChainIndexerConfig = {},
    private readonly associator?: TransactionAssociator,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.enabled = config.enabled ?? false;
    this.eventWalletLower = (config.eventWalletAddress ?? "").toLowerCase();
    this.watchedAddresses = new Set(
      [config.eventWalletAddress, config.paymentRouterAddress]
        .filter((a): a is string => Boolean(a && a.length > 0))
        .map((a) => a.toLowerCase()),
    );
    this.minConfirmations = config.minConfirmations ?? 2;
    this.reorgLookbackBlocks = config.reorgLookbackBlocks ?? 12;
  }

  seedFixtures(): void {
    for (const tx of observatoryFixtures) {
      this.store.upsertTransaction(tx);
    }
  }

  async pollNextBatch(maxBlocks = 25): Promise<{
    processedBlocks: number;
    ingestedTransactions: number;
    reorgDetected: boolean;
  }> {
    const latestBlock = await this.rpc.getLatestBlockNumber();
    const checkpoint = this.store.getCheckpoint();
    let reorgDetected = false;

    if (
      checkpoint.lastProcessedBlock > 0 &&
      checkpoint.lastProcessedBlockHash
    ) {
      const checkBlock = await this.rpc.getBlockWithTransactions(
        checkpoint.lastProcessedBlock,
      );
      if (
        !checkBlock ||
        checkBlock.hash.toLowerCase() !==
          checkpoint.lastProcessedBlockHash.toLowerCase()
      ) {
        reorgDetected = true;
        const safeBlock = Math.max(
          0,
          checkpoint.lastProcessedBlock - this.reorgLookbackBlocks,
        );
        this.store.markReorgedFromBlock(
          safeBlock + 1,
          this.now().toISOString(),
        );
        const safeHeader =
          safeBlock > 0
            ? await this.rpc.getBlockWithTransactions(safeBlock)
            : null;
        this.store.saveCheckpoint({
          chainId: POLYGON_AMOY_CHAIN_ID_NUM,
          lastProcessedBlock: safeBlock,
          lastProcessedBlockHash: safeHeader?.hash ?? "",
          latestChainBlock: latestBlock,
          lagBlocks: Math.max(0, latestBlock - safeBlock),
          updatedAt: this.now().toISOString(),
        });
      }
    }

    const activeCheckpoint = this.store.getCheckpoint();
    const firstBlock =
      activeCheckpoint.lastProcessedBlock > 0
        ? activeCheckpoint.lastProcessedBlock + 1
        : Math.max(1, this.config.startBlock ?? latestBlock);

    if (firstBlock > latestBlock) {
      this.store.saveCheckpoint({
        ...activeCheckpoint,
        latestChainBlock: latestBlock,
        lagBlocks: 0,
        updatedAt: this.now().toISOString(),
      });
      return { processedBlocks: 0, ingestedTransactions: 0, reorgDetected };
    }

    const targetEnd = Math.min(latestBlock, firstBlock + maxBlocks - 1);
    const result = await this.ingestRange(firstBlock, targetEnd, latestBlock);
    return { ...result, reorgDetected };
  }

  async backfillRange(
    fromBlock: number,
    toBlock: number,
  ): Promise<{ processedBlocks: number; ingestedTransactions: number }> {
    const latest = await this.rpc.getLatestBlockNumber();
    return this.ingestRange(fromBlock, toBlock, latest, false);
  }

  private async ingestRange(
    fromBlock: number,
    toBlock: number,
    latestChainBlock: number,
    advanceCheckpoint = true,
  ): Promise<{ processedBlocks: number; ingestedTransactions: number }> {
    let processedBlocks = 0;
    let ingestedTransactions = 0;

    for (let blockNum = fromBlock; blockNum <= toBlock; blockNum += 1) {
      const block = await this.rpc.getBlockWithTransactions(blockNum);
      if (!block) {
        break;
      }

      const count = await this.processSingleBlock(block, latestChainBlock);
      ingestedTransactions += count;
      processedBlocks += 1;

      if (advanceCheckpoint) {
        this.store.saveCheckpoint({
          chainId: POLYGON_AMOY_CHAIN_ID_NUM,
          lastProcessedBlock: block.number,
          lastProcessedBlockHash: block.hash,
          latestChainBlock,
          lagBlocks: Math.max(0, latestChainBlock - block.number),
          updatedAt: this.now().toISOString(),
        });
      }
    }

    return { processedBlocks, ingestedTransactions };
  }

  private async processSingleBlock(
    block: RawAmoyBlock,
    latestChainBlock: number,
  ): Promise<number> {
    let ingested = 0;
    const confirmations = Math.max(0, latestChainBlock - block.number + 1);

    for (const tx of block.transactions) {
      const fromLower = tx.from.toLowerCase();
      const toLower = (tx.to ?? "").toLowerCase();
      const isWatched =
        this.watchedAddresses.size === 0 ||
        this.watchedAddresses.has(fromLower) ||
        this.watchedAddresses.has(toLower);

      if (!isWatched) continue;

      const receipt = await this.rpc.getTransactionReceipt(tx.hash);
      if (!receipt) continue;

      const decodedLog = decodePaymentReferenceFromLogs(receipt.logs);
      const gasFeeWei = calculateGasFeeWei(
        receipt.gasUsed,
        receipt.effectiveGasPriceWei,
      );

      let status: NormalizedChainTransaction["status"] = "pending";
      if (receipt.status === "reverted") {
        status = "failed";
      } else if (confirmations >= this.minConfirmations) {
        status = "confirmed";
      }

      let purpose: NormalizedChainTransaction["purpose"] = "other";
      if (decodedLog.paymentReference) {
        purpose = "purchase";
      } else if (this.eventWalletLower && fromLower === this.eventWalletLower) {
        purpose = "allocation";
      }

      const timestamp = this.now().toISOString();
      const existing = this.store.getTransaction(tx.hash);

      const baseRecord: NormalizedChainTransaction = {
        hash: tx.hash.toLowerCase(),
        chainId: POLYGON_AMOY_CHAIN_ID_NUM,
        status,
        fulfillmentState:
          existing?.fulfillmentState ??
          (status === "failed" ? "failed" : "awaiting_verification"),
        blockNumber: block.number,
        blockHash: block.hash,
        blockTimestamp: block.timestampIso,
        from: tx.from,
        to: tx.to ?? "",
        valueWei: tx.valueWei,
        gasUsed: receipt.gasUsed,
        effectiveGasPriceWei: receipt.effectiveGasPriceWei,
        gasFeeWei,
        purpose,
        ...(decodedLog.paymentReference
          ? { paymentReference: decodedLog.paymentReference }
          : {}),
        explorerUrl: buildAmoyExplorerUrl(tx.hash),
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      };

      const hint = this.associator?.(baseRecord);
      if (hint) {
        baseRecord.purpose = hint.purpose;
        if (hint.fulfillmentState) {
          baseRecord.fulfillmentState = hint.fulfillmentState;
        }
        if (hint.relatedOperationId) {
          baseRecord.relatedOperationId = hint.relatedOperationId;
        }
        if (hint.playerId) {
          baseRecord.playerId = hint.playerId;
        }
        if (hint.itemName) {
          baseRecord.itemName = hint.itemName;
        }
      }

      this.store.upsertTransaction(baseRecord);
      ingested += 1;
    }

    return ingested;
  }

  getHealth(): IndexerHealthStatus {
    const isFailover = this.rpc instanceof FailoverAmoyRpcClient;
    return {
      enabled: this.enabled,
      checkpoint: this.store.getCheckpoint(),
      primaryRpcHealthy: isFailover ? this.rpc.primaryHealthy : true,
      fallbackRpcHealthy: isFailover ? this.rpc.fallbackHealthy : true,
      ...(isFailover
        ? {
            primaryFailures: this.rpc.primaryFailures,
            fallbackFailures: this.rpc.fallbackFailures,
          }
        : {}),
      activeRpc: isFailover
        ? this.rpc.lastUsed
        : this.enabled
          ? "primary"
          : "fixture",
      indexedTransactionCount: this.store.listTransactions().length,
    };
  }

  /** Verifies that the configured RPC endpoint serves Polygon Amoy (80002). */
  async verifyChainId(): Promise<void> {
    if (!this.rpc.getChainId) {
      throw new Error(
        "Configured Amoy RPC client does not expose chain ID verification",
      );
    }
    const chainId = await this.rpc.getChainId();
    if (chainId !== POLYGON_AMOY_CHAIN_ID_NUM) {
      throw new Error(
        `Unexpected RPC chainId ${chainId}; expected Polygon Amoy (${POLYGON_AMOY_CHAIN_ID_NUM})`,
      );
    }
  }

  /**
   * Starts a non-overlapping polling loop for deployed runtime indexing.
   * Call `stop()` during graceful shutdown.
   */
  startPollLoop(
    intervalMs = 15_000,
    maxBlocks = 25,
    onError?: (error: unknown) => void,
  ): { stop(): void } {
    if (!this.enabled) {
      return { stop: () => undefined };
    }
    let stopped = false;
    let inFlight = false;

    const tick = () => {
      if (stopped || inFlight) return;
      inFlight = true;
      void this.pollNextBatch(maxBlocks)
        .catch((error) => {
          onError?.(error);
        })
        .finally(() => {
          inFlight = false;
        });
    };

    tick();
    const timer = setInterval(tick, intervalMs);
    timer.unref?.();

    return {
      stop: () => {
        stopped = true;
        clearInterval(timer);
      },
    };
  }
}
