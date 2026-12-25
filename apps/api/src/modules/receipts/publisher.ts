/**
 * The automated publisher ("account 2"). It holds SUBMITTER_ROLE on the
 * receipt contract and nothing else: it cannot administer, pause or move
 * anything, and the contract holds no value.
 *
 * Each pass it takes the oldest queued receipts (at most ten purchases, or one
 * refund) and publishes them in ONE transaction, in a way that survives a
 * crash at any point:
 *
 *   1. build and sign the transaction locally (nothing is sent yet);
 *   2. write the signed bytes and hash to the database outbox;
 *   3. broadcast it;
 *   4. read it back from the chain and hand the hash to ReceiptPublishing,
 *      which compares every event with the database before any receipt is
 *      marked published. The ReceiptTracker then counts confirmations.
 *
 * Before sending anything new, a pass first settles whatever the outbox still
 * holds: it finds the transaction on chain, or sends the same signed bytes
 * again (same hash, so it can only ever land once). Only a transaction that is
 * reverted, or whose nonce was used by another, is given up, and its receipts
 * stay queued. A database rule allows one unresolved transaction per account,
 * so two processes cannot both send a batch. The contract also refuses any ID
 * it has already recorded, so a purchase can never be recorded twice.
 *
 * The key comes from RECEIPT_PUBLISHER_SIGNER_SECRET_REF (`file:` or `env:`)
 * and is never logged, returned or stored. Stored are only the signed bytes.
 */
import {
  createPublicClient,
  createWalletClient,
  fallback,
  http,
  keccak256,
  type Hex,
  type LocalAccount,
  type Transport,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { polygonAmoy } from "viem/chains";
import {
  MAX_RECEIPTS_PER_TRANSACTION,
  publishCall,
  type PendingReceipt,
  type PublisherStatus,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { ReceiptChain } from "./chain.js";
import type { ReceiptPublishing } from "./publishing.js";
import type { OutboxRow, ReceiptRow, ReceiptStore } from "./store.js";
import { describeError } from "./tracker.js";

export interface PreparedTransaction {
  hash: string;
  raw: string;
  nonce: number;
  gas: bigint;
  maxFeePerGas: bigint;
}

export interface ReceiptSigner {
  /** Lower-case address of the publishing account. */
  readonly address: string;
  /**
   * Simulates, estimates and signs. Sends nothing. Throws if the call would
   * revert (for example a repeated ID).
   */
  prepare(call: { to: string; data: string }): Promise<PreparedTransaction>;
  /** Sends already-signed bytes. Sending the same bytes twice is harmless. */
  broadcast(raw: string): Promise<void>;
  /** Native balance, in wei. */
  balance(): Promise<bigint>;
  /** Transactions this account has had mined: its next unused nonce. */
  minedNonce(): Promise<number>;
}

/** Signs locally with `account`; the node never holds or sees the key. */
export function signerFromAccount(
  account: LocalAccount,
  transport: Transport,
): ReceiptSigner {
  const wallet = createWalletClient({ account, chain: polygonAmoy, transport });
  const reader = createPublicClient({ chain: polygonAmoy, transport });
  return {
    address: account.address.toLowerCase(),
    async prepare({ to, data }) {
      const request = await wallet.prepareTransactionRequest({
        account,
        chain: polygonAmoy,
        to: to as Hex,
        data: data as Hex,
      });
      const raw = await wallet.signTransaction(request as never);
      return {
        hash: keccak256(raw),
        raw,
        nonce: Number(request.nonce),
        gas: BigInt(request.gas ?? 0n),
        maxFeePerGas: BigInt(request.maxFeePerGas ?? request.gasPrice ?? 0n),
      };
    },
    async broadcast(raw) {
      try {
        await reader.sendRawTransaction({ serializedTransaction: raw as Hex });
      } catch (error) {
        // The node already has it, or it is already mined: both are fine.
        if (
          /already known|known transaction|nonce too low|already imported/i.test(
            describeError(error),
          )
        )
          return;
        throw error;
      }
    },
    balance: () => reader.getBalance({ address: account.address }),
    minedNonce: () => reader.getTransactionCount({ address: account.address }),
  };
}

/** Builds the signer from a 0x + 64 hex key. The key is never echoed. */
export function signerFromKey(
  key: string,
  transport: Transport | string[],
): ReceiptSigner {
  // Wallets export a key as 64 hex characters, with or without the 0x prefix,
  // and a file may end in a newline. Only those are accepted: the check below
  // stays strict.
  const trimmed = key.trim();
  key = /^[0-9a-fA-F]{64}$/.test(trimmed) ? `0x${trimmed}` : trimmed;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key))
    throw new Error(
      "RECEIPT_PUBLISHER_SIGNER_SECRET_REF must resolve to 0x followed by 64 hex characters",
    );
  return signerFromAccount(
    privateKeyToAccount(key as Hex),
    Array.isArray(transport)
      ? fallback(transport.map((url) => http(url)))
      : transport,
  );
}

export interface PublisherOptions {
  /** One sanitized line per event; defaults to the console. Never gets keys. */
  log?: (line: string) => void;
  /** Batches sent in one pass, so a backlog drains without running away. */
  maxBatchesPerRun: number;
  /** Most transactions the account may send in any rolling hour. */
  maxTransactionsPerHour: number;
  /** Refuses to sign if the fee per gas would exceed this (wei). */
  maxFeePerGasWei: bigint;
  /** Refuses to sign if the gas limit would exceed this. */
  maxGasPerTransaction: bigint;
  /** Wait this long for a sent transaction in one pass; the next pass resumes. */
  mineTimeoutMs: number;
  pollMs: number;
  /** A transaction the chain never showed, whose nonce was used by something else. */
  droppedAfterMs: number;
}

export const DEFAULT_PUBLISHER_OPTIONS: PublisherOptions = {
  maxBatchesPerRun: 5,
  maxTransactionsPerHour: 60,
  // Amoy's usual fee is tens of gwei; this stops a spike from burning POL.
  maxFeePerGasWei: 150n * 10n ** 9n,
  // Ten purchases use about 304k gas; this leaves room and no more.
  maxGasPerTransaction: 600_000n,
  mineTimeoutMs: 120_000,
  pollMs: 2_000,
  droppedAfterMs: 10 * 60_000,
};

const toPending = (row: ReceiptRow): PendingReceipt => ({
  receiptId: row.id,
  kind: row.kind,
  itemId: row.itemId,
  itemName: row.itemId,
  snowflakes: row.snowflakes,
  at: Math.floor(row.occurredAt.getTime() / 1000),
  playerReference: row.playerReference,
  itemReference: row.itemReference,
  parentId: row.parentId,
  schemaVersion: row.schemaVersion,
  createdAt: row.createdAt.toISOString(),
  blocked: null,
});

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export class ReceiptPublisher {
  private busy = false;
  private inFlight: string | null = null;
  private isSubmitter: boolean | null = null;
  private lastRunAt: Date | null = null;
  private lastPublishedAt: Date | null = null;
  private lastError: string | null = null;

  constructor(
    private readonly store: ReceiptStore,
    private readonly chain: ReceiptChain,
    private readonly publishing: ReceiptPublishing,
    private readonly signer: ReceiptSigner,
    private readonly options: PublisherOptions = DEFAULT_PUBLISHER_OPTIONS,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private say(line: string): void {
    (this.options.log ?? ((text) => console.log(text)))(
      `[receipts] publisher ${this.signer.address.slice(0, 8)}…: ${line}`,
    );
  }

  get address(): string {
    return this.signer.address;
  }

  status(): PublisherStatus {
    return {
      address: this.signer.address,
      enabled: true,
      state: "running",
      isSubmitter: this.isSubmitter,
      lastRunAt: this.lastRunAt?.toISOString() ?? null,
      lastPublishedAt: this.lastPublishedAt?.toISOString() ?? null,
      lastError: this.lastError,
      inFlight: this.inFlight,
    };
  }

  /** Publishes what is queued. Never throws; the reason is kept in status(). */
  async run(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.lastRunAt = this.now();
    try {
      await this.drain();
      this.lastError = null;
    } catch (error) {
      const reason = describeError(error);
      // Say it once per distinct failure, not every 15 seconds.
      if (reason !== this.lastError) this.say(`stopped: ${reason}`);
      this.lastError = reason;
    } finally {
      this.busy = false;
    }
  }

  private async drain(): Promise<void> {
    const contract = await this.publishing.contract();
    if (!contract) return;
    await this.chain.assertAmoy();

    // Whatever an earlier pass (or process) left unresolved comes first.
    if (!(await this.reconcile(true))) return;

    this.isSubmitter = await this.chain.hasSubmitterRole(
      contract.address,
      this.signer.address,
    );
    if (!this.isSubmitter)
      throw new Error(
        "The publisher account does not hold SUBMITTER_ROLE on the receipt contract",
      );
    if (await this.chain.isPaused(contract.address))
      throw new Error("The receipt contract is paused");

    for (let n = 0; n < this.options.maxBatchesPerRun; n += 1) {
      const batch = await this.nextBatch();
      if (!batch.length) return;
      const sent = await this.store.outboxCountSince(
        this.signer.address,
        new Date(this.now().getTime() - 3_600_000),
      );
      if (sent >= this.options.maxTransactionsPerHour)
        throw new Error(
          `Hourly limit of ${this.options.maxTransactionsPerHour} transactions reached`,
        );
      await this.send(contract.address, batch);
      if (!(await this.reconcile(true))) return;
    }
  }

  /** The oldest queued purchases (up to ten), or one refund whose purchase is confirmed. */
  private async nextBatch(): Promise<ReceiptRow[]> {
    const { rows } = await this.store.listPending(
      MAX_RECEIPTS_PER_TRANSACTION * 4,
    );
    const ready = rows.filter((row) => row.parentConfirmed);
    const first = ready[0];
    if (!first) return [];
    if (first.kind === "refund") return [first];
    return ready
      .filter((row) => row.kind === "purchase")
      .slice(0, MAX_RECEIPTS_PER_TRANSACTION);
  }

  /** Sign, record, broadcast. The limits are checked before anything is stored. */
  private async send(contract: string, batch: ReceiptRow[]): Promise<void> {
    const call = publishCall(batch.map(toPending));
    const tx = await this.signer.prepare({ to: contract, data: call.data });
    if (tx.gas > this.options.maxGasPerTransaction)
      throw new Error(
        `Gas limit ${tx.gas} is above the ceiling of ${this.options.maxGasPerTransaction}`,
      );
    if (tx.maxFeePerGas > this.options.maxFeePerGasWei)
      throw new Error(
        `Fee per gas ${tx.maxFeePerGas / 10n ** 9n} gwei is above the ceiling of ${this.options.maxFeePerGasWei / 10n ** 9n} gwei; waiting`,
      );
    const balance = await this.signer.balance();
    if (balance < tx.gas * tx.maxFeePerGas)
      throw new Error(
        "The publisher account has too little POL for this batch",
      );
    // Recorded before it is sent: after a crash the hash is still known.
    await this.store.outboxAdd({
      transactionHash: tx.hash,
      sender: this.signer.address,
      contractAddress: contract,
      nonce: tx.nonce,
      rawTransaction: tx.raw,
      receiptIds: batch.map((row) => row.id),
      maxFeePerGas: tx.maxFeePerGas,
      gasLimit: tx.gas,
    });
    this.inFlight = tx.hash;
    await this.signer.broadcast(tx.raw);
    await this.store.outboxMark(tx.hash, "broadcast");
  }

  /**
   * Settles the outbox's unresolved transaction. True once there is none
   * (recorded, reverted or dropped); false while it is still waiting.
   * `wait` keeps looking until the transaction is mined or the pass times out.
   */
  private async reconcile(wait = false): Promise<boolean> {
    const open = await this.store.outboxOpen(this.signer.address);
    if (!open) {
      this.inFlight = null;
      return true;
    }
    this.inFlight = open.transactionHash;
    const deadline = Date.now() + this.options.mineTimeoutMs;
    for (;;) {
      if (await this.settle(open)) {
        this.inFlight = null;
        return true;
      }
      if (!wait) return false;
      if (Date.now() >= deadline) {
        // One last look, read-only: a transaction mined while the last
        // iteration was running must not wait for the next cycle. It never
        // sends anything, so it adds at most one chain read and one record.
        if (await this.settle(open, true)) {
          this.inFlight = null;
          return true;
        }
        return false;
      }
      await sleep(this.options.pollMs);
    }
  }

  private async settle(open: OutboxRow, lookOnly = false): Promise<boolean> {
    const hash = open.transactionHash;
    const mined = await this.chain.getTransaction(hash).catch(() => null);
    if (mined) {
      if (!mined.success) {
        await this.store.outboxMark(hash, "reverted", "Reverted on chain");
        throw new Error(`Transaction ${hash} reverted on chain`);
      }
      try {
        await this.publishing.submitTransaction(hash);
      } catch (error) {
        // Already attached, e.g. by the administrator pasting the hash.
        if (!(
          error instanceof ApiRouteError && error.code === "ALREADY_PUBLISHED"
        ))
          throw error;
      }
      await this.store.outboxMark(hash, "recorded");
      this.lastPublishedAt = this.now();
      this.say(`published a batch in transaction ${hash}`);
      return true;
    }
    // Not on chain. If its nonce was used by another transaction it is gone.
    const used = await this.signer.minedNonce();
    if (
      used > open.nonce &&
      this.now().getTime() - open.updatedAt.getTime() >=
        this.options.droppedAfterMs
    ) {
      await this.store.outboxMark(
        hash,
        "dropped",
        "Nonce used by another transaction",
      );
      return true;
    }
    if (used <= open.nonce && !lookOnly) {
      // Same signed bytes, same hash: re-sending can only land it once.
      try {
        await this.signer.broadcast(open.rawTransaction);
        if (open.status === "signed")
          await this.store.outboxMark(hash, "broadcast");
      } catch (error) {
        await this.store.outboxNote(hash, describeError(error));
        throw error;
      }
    }
    return false;
  }
}
