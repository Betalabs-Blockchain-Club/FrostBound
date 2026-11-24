import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  POLYGON_AMOY_CHAIN_ID_NUM,
  type IndexerCheckpoint,
  type NormalizedChainTransaction,
} from "@frostbound/contracts";

export interface PersistedIndexerState {
  checkpoint: IndexerCheckpoint;
  transactions: NormalizedChainTransaction[];
}

export interface DurableIndexerStore {
  getCheckpoint(): IndexerCheckpoint;
  saveCheckpoint(checkpoint: IndexerCheckpoint): void;
  upsertTransaction(tx: NormalizedChainTransaction): void;
  getTransaction(hash: string): NormalizedChainTransaction | undefined;
  listTransactions(): NormalizedChainTransaction[];
  markReorgedFromBlock(fromBlockInclusive: number, updatedAt: string): number;
}

class BaseIndexerStore implements DurableIndexerStore {
  protected state: PersistedIndexerState;

  constructor(initial?: PersistedIndexerState) {
    this.state = initial ?? {
      checkpoint: {
        chainId: POLYGON_AMOY_CHAIN_ID_NUM,
        lastProcessedBlock: 0,
        lastProcessedBlockHash: "",
        latestChainBlock: 0,
        lagBlocks: 0,
        updatedAt: new Date(0).toISOString(),
      },
      transactions: [],
    };
  }

  protected persist(): void {}

  getCheckpoint(): IndexerCheckpoint {
    return { ...this.state.checkpoint };
  }

  saveCheckpoint(checkpoint: IndexerCheckpoint): void {
    this.state.checkpoint = { ...checkpoint };
    this.persist();
  }

  upsertTransaction(tx: NormalizedChainTransaction): void {
    const normalizedHash = tx.hash.toLowerCase();
    const record: NormalizedChainTransaction = { ...tx, hash: normalizedHash };
    const idx = this.state.transactions.findIndex(
      (item) => item.hash === normalizedHash,
    );
    if (idx >= 0) {
      this.state.transactions[idx] = record;
    } else {
      this.state.transactions.push(record);
    }
    this.persist();
  }

  getTransaction(hash: string): NormalizedChainTransaction | undefined {
    const found = this.state.transactions.find(
      (item) => item.hash === hash.toLowerCase(),
    );
    return found ? { ...found } : undefined;
  }

  listTransactions(): NormalizedChainTransaction[] {
    return this.state.transactions
      .slice()
      .sort((a, b) => b.blockNumber - a.blockNumber)
      .map((t) => ({ ...t }));
  }

  markReorgedFromBlock(fromBlockInclusive: number, updatedAt: string): number {
    let count = 0;
    for (const tx of this.state.transactions) {
      if (tx.blockNumber >= fromBlockInclusive && tx.status !== "reorged") {
        tx.status = "reorged";
        tx.fulfillmentState = "reconciliation_required";
        tx.updatedAt = updatedAt;
        count += 1;
      }
    }
    if (count > 0) {
      this.persist();
    }
    return count;
  }
}

export class InMemoryIndexerStore extends BaseIndexerStore {}

export class JsonFileIndexerStore extends BaseIndexerStore {
  constructor(private readonly filePath: string) {
    super(JsonFileIndexerStore.load(filePath));
  }

  private static load(filePath: string): PersistedIndexerState | undefined {
    try {
      const raw = readFileSync(filePath, "utf-8");
      return JSON.parse(raw) as PersistedIndexerState;
    } catch {
      return undefined;
    }
  }

  protected override persist(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), "utf-8");
  }
}
