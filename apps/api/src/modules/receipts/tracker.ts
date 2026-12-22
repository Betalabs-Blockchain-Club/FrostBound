/**
 * Follows the transactions an administrator published: counts confirmations,
 * and notices when a failure or a reorganisation changes the answer. It only
 * reads the chain. A transaction it can no longer find puts its receipts back
 * to pending, where they can be published again; the contract refuses a
 * repeated ID, so nothing can be recorded twice.
 */
import {
  decodeEvents,
  eventMatches,
  type MinedTransaction,
  type ReceiptChain,
} from "./chain.js";
import type { ReceiptStore, TransactionRow } from "./store.js";

export interface TrackerOptions {
  minConfirmations: number;
  /** How far back a confirmed transaction is still checked against the chain. */
  reorgWindowBlocks: number;
  /** How long a transaction the chain no longer shows is waited for. */
  missingAfterMs: number;
  /**
   * A transaction is treated as gone only if the chain has gone on not
   * showing it for at least this long after the first "not found". One answer
   * from a node that is behind (or an API that has just woken up after hours)
   * is never enough, however long ago the transaction was last seen.
   */
  missingConfirmGapMs: number;
  /** Transactions looked at in one pass. */
  batchSize: number;
}

export const DEFAULT_TRACKER_OPTIONS: TrackerOptions = {
  minConfirmations: 5,
  reorgWindowBlocks: 256,
  missingAfterMs: 30 * 60_000,
  missingConfirmGapMs: 5 * 60_000,
  batchSize: 32,
};

/** Never an RPC URL: those carry API keys. */
export function describeError(error: unknown): string {
  const known = error as { shortMessage?: string; message?: string };
  return (known?.shortMessage ?? known?.message ?? "Unknown error")
    .replace(/(https?|wss?):\/\/\S+/g, "[rpc]")
    .replace(/\b0x[0-9a-fA-F]{65,}\b/g, "[hex]") // calldata, signed transactions, keys
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, (word) =>
      /^0x[0-9a-fA-F]{64}$/.test(word) ? word : "[redacted]",
    )
    .slice(0, 300);
}

export class ReceiptTracker {
  constructor(
    private readonly store: ReceiptStore,
    private readonly chain: ReceiptChain,
    private readonly options: TrackerOptions = DEFAULT_TRACKER_OPTIONS,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** One pass. An unreachable network changes nothing. */
  async run(signal?: AbortSignal): Promise<void> {
    await this.chain.assertAmoy();
    const head = await this.chain.getBlockNumber();
    const tracked = await this.store.listTracked(
      head - this.options.reorgWindowBlocks,
      this.options.batchSize,
    );
    for (const tx of tracked) {
      // A lost lock or a timeout stops the pass between transactions.
      if (signal?.aborted) return;
      try {
        await this.follow(tx);
      } catch (error) {
        await this.store
          .note(tx.transactionHash, describeError(error), this.now())
          .catch(() => undefined);
      }
    }
  }

  /** Brings one transaction, and its receipts, up to date with the chain. */
  async follow(tx: TransactionRow): Promise<void> {
    const now = this.now();
    const mined = await this.chain.getTransaction(tx.transactionHash);
    if (!mined) return this.missing(tx, now);
    if (!mined.success) {
      await this.store.release(
        tx.transactionHash,
        "failed",
        "The transaction was reverted",
        now,
      );
      return;
    }

    const rows = await this.store.rowsOf(tx.transactionHash);
    const events = decodeEvents(mined.logs, tx.contractAddress);
    // Each receipt must still be exactly one of this transaction's events.
    const logs = rows.map((row) => {
      const event = events.find((e) => e.id.toLowerCase() === row.id);
      return event && eventMatches(event, row)
        ? { id: row.id, logIndex: event.logIndex }
        : null;
    });
    if (
      logs.some((log) => !log) ||
      mined.to?.toLowerCase() !== tx.contractAddress.toLowerCase()
    ) {
      await this.store.release(
        tx.transactionHash,
        "failed",
        "The chain does not hold these receipts in this transaction",
        now,
      );
      return;
    }
    await this.store.settle(tx.transactionHash, {
      status:
        mined.confirmations >= this.options.minConfirmations
          ? "confirmed"
          : "confirming",
      blockNumber: mined.blockNumber,
      blockHash: mined.blockHash,
      logs: logs as { id: string; logIndex: number }[],
      gasUsed: mined.gasUsed,
      effectiveGasPrice: mined.effectiveGasPrice,
      now,
    });
  }

  /**
   * Not on chain: a reorganisation, or a node that is behind.
   *
   * The first "not found" is only written down (in last_error, with its time).
   * Later passes may act on it only once the chain has kept not showing the
   * transaction for `missingConfirmGapMs`; any sighting (settle) clears it.
   * So a transaction is never given up on one answer, and a single stale
   * node cannot undo a confirmation.
   */
  private async missing(tx: TransactionRow, now: Date): Promise<void> {
    const since = missingSince(tx.lastError);
    if (!since) {
      await this.store.note(
        tx.transactionHash,
        `${MISSING_PREFIX}${now.toISOString()}`,
        now,
      );
      return;
    }
    if (now.getTime() - since.getTime() < this.options.missingConfirmGapMs) {
      // Keep the original time; only record that we looked again.
      await this.store.note(tx.transactionHash, tx.lastError, now);
      return;
    }
    const seen = tx.lastSeenAt?.getTime() ?? tx.submittedAt.getTime();
    if (now.getTime() - seen >= this.options.missingAfterMs)
      return void (await this.store.release(
        tx.transactionHash,
        "dropped",
        "The transaction is no longer on chain",
        now,
      ));
    if (tx.status === "confirmed" || tx.blockNumber !== null)
      return void (await this.store.unconfirm(
        tx.transactionHash,
        "The chain reorganised; waiting for the transaction to return",
        now,
      ));
    await this.store.note(tx.transactionHash, tx.lastError, now);
  }
}

const MISSING_PREFIX = "Not found on chain since ";

/** When the chain first failed to show this transaction, if it is noted. */
export function missingSince(lastError: string | null): Date | null {
  if (!lastError?.startsWith(MISSING_PREFIX)) return null;
  const parsed = new Date(lastError.slice(MISSING_PREFIX.length));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export type { MinedTransaction };
