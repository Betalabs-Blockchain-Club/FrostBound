/**
 * Test-only helpers for the receipt publisher, tracker and outbox: a scriptable
 * fake chain and signer over a REAL store on a LOCAL PostgreSQL. Nothing here
 * can reach a network: the fakes never open a socket, and the database helper
 * refuses any non-loopback host.
 */
import { randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { encodeAbiParameters, encodeEventTopics, keccak256, toHex } from "viem";
import type { Log } from "viem";
import { RECEIPT_ABI } from "@frostbound/contracts";
import type { MinedTransaction, ReceiptChain } from "./chain.js";
import type { PreparedTransaction, ReceiptSigner } from "./publisher.js";
import { createReceiptRecorder } from "./recorder.js";
import { ReceiptStore, type ReceiptRow } from "./store.js";
import { dropDatabaseWhenIdle } from "../../test-support/dropDatabase.js";

export const CONTRACT = `0x${"c1".repeat(20)}`;
export const SENDER = `0x${"a2".repeat(20)}`;
export const SECRET = "receipt-test-secret-0123456789abcdef-xyz";

export const adminUrl = process.env.RECEIPTS_TEST_ADMIN_URL;
if (
  adminUrl &&
  !/^postgres(ql)?:\/\/[^/@]*@(127\.0\.0\.1|localhost)[:/]/.test(adminUrl)
)
  throw new Error("RECEIPTS_TEST_ADMIN_URL must be a loopback database");

const migrationDirectory = fileURLToPath(
  new URL("../../../migrations/", import.meta.url),
);

export interface TestDatabase {
  /** The database's own URL (loopback), for lock connections. */
  readonly url: string;
  /** Opens another pool on the same database: a second "process". */
  pool(): pg.Pool;
  store(): ReceiptStore;
  drop(): Promise<void>;
}

/** A fresh, fully migrated database; dropped by `drop()`. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `receipts_t${randomBytes(4).toString("hex")}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(adminUrl!);
  url.pathname = `/${name}`;
  const pools: pg.Pool[] = [];
  const open = () => {
    const pool = new pg.Pool({ connectionString: url.toString(), max: 8 });
    pool.on("error", () => undefined); // a forced drop ends idle clients
    pools.push(pool);
    return pool;
  };
  const first = open();
  for (const file of (await readdir(migrationDirectory))
    .filter((f) => /^\d+_[a-z0-9_]+\.sql$/.test(f))
    .sort())
    await first.query(await readFile(`${migrationDirectory}${file}`, "utf8"));
  return {
    url: url.toString(),
    pool: open,
    store: () => new ReceiptStore(open()),
    async drop() {
      await Promise.all(pools.map((pool) => pool.end().catch(() => undefined)));
      await dropDatabaseWhenIdle(admin, name);
      await admin.end();
    },
  };
}

let counter = 0;
/** A purchase and its queued receipt, written the way the real purchase path does. */
export async function queueReceipt(
  pool: pg.Pool,
  at = new Date("2026-12-01T10:00:00Z"),
): Promise<string> {
  counter += 1;
  const source = `purchase_${counter}`;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO cottage_decoration_purchases
         (player_id, idempotency_key, item_id, snowflake_price, source_purchase_id, created_at)
       VALUES ($1, $2, 'item_tree', 10, $3, $4)`,
      [`stg_${counter}`, `key_${counter}`, source, at],
    );
    await createReceiptRecorder(SECRET).purchase(client, {
      playerId: `stg_${counter}`,
      itemId: "item_tree",
      price: 10,
      sourcePurchaseId: source,
      at,
    });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  const row = await pool.query<{ id: string }>(
    "SELECT id FROM purchase_receipts WHERE source_purchase_id = $1",
    [source],
  );
  // Created a minute apart so the oldest-first order is stable.
  await pool.query(
    "UPDATE purchase_receipts SET created_at = $2 WHERE id = $1",
    [row.rows[0]!.id, new Date(at.getTime() + counter * 60_000)],
  );
  return row.rows[0]!.id;
}

export const hashOf = (label: string) => keccak256(toHex(label));

/** The chain's view of a mined transaction that recorded exactly `rows`. */
export function minedFor(
  hash: string,
  rows: ReceiptRow[],
  options: {
    blockNumber?: number;
    blockHash?: string;
    confirmations?: number;
    success?: boolean;
    to?: string;
  } = {},
): MinedTransaction {
  const blockNumber = options.blockNumber ?? 500;
  const logs = rows.map(
    (row, index): Log =>
      ({
        address: CONTRACT,
        blockHash: options.blockHash ?? hashOf(`block-${blockNumber}`),
        blockNumber: BigInt(blockNumber),
        data: encodeAbiParameters(
          [{ type: "uint256" }, { type: "uint64" }, { type: "uint16" }],
          [
            BigInt(row.snowflakes),
            BigInt(Math.floor(row.occurredAt.getTime() / 1000)),
            row.schemaVersion,
          ],
        ),
        logIndex: index,
        removed: false,
        topics: encodeEventTopics({
          abi: RECEIPT_ABI,
          eventName: "PurchaseRecorded",
          args: {
            purchaseId: row.id as `0x${string}`,
            playerReference: row.playerReference as `0x${string}`,
            itemReference: row.itemReference as `0x${string}`,
          },
        }),
        transactionHash: hash as `0x${string}`,
        transactionIndex: 0,
      }) as Log,
  );
  return {
    success: options.success ?? true,
    blockNumber,
    blockHash: options.blockHash ?? hashOf(`block-${blockNumber}`),
    confirmations: options.confirmations ?? 1,
    from: SENDER,
    to: options.to ?? CONTRACT,
    contractAddress: null,
    chainId: 80002,
    gasUsed: 250_000n,
    effectiveGasPrice: 30_000_000_000n,
    logs,
  };
}

export type ChainAnswer = MinedTransaction | null | Error;

/** Scriptable chain: a fixed answer per hash, or a queue of one-shot answers. */
export class FakeChain implements ReceiptChain {
  head = 600;
  amoy = true;
  submitter = true;
  paused = false;
  readonly calls: string[] = [];
  /** Runs before every getTransaction: lets a test pause one "process". */
  gate: ((hash: string, call: number) => Promise<void>) | undefined;
  private readonly fixed = new Map<string, ChainAnswer>();
  private readonly queued = new Map<string, ChainAnswer[]>();
  private callCount = 0;

  set(hash: string, answer: ChainAnswer) {
    this.fixed.set(hash, answer);
  }
  /** One-shot answers served before the fixed one. */
  enqueue(hash: string, ...answers: ChainAnswer[]) {
    this.queued.set(hash, [...(this.queued.get(hash) ?? []), ...answers]);
  }
  async assertAmoy() {
    if (!this.amoy) throw new Error("RPC is unreachable");
  }
  async getBlockNumber() {
    return this.head;
  }
  async getTransaction(hash: string) {
    this.callCount += 1;
    this.calls.push(hash);
    await this.gate?.(hash, this.callCount);
    const next = this.queued.get(hash)?.shift();
    const answer = next !== undefined ? next : (this.fixed.get(hash) ?? null);
    if (answer instanceof Error) throw answer;
    return answer;
  }
  async getCode() {
    return "0x6080";
  }
  async isPaused() {
    return this.paused;
  }
  async hasSubmitterRole() {
    return this.submitter;
  }
  async hasAdminRole() {
    return true;
  }
  async hasPauserRole() {
    return true;
  }
}

/** Scriptable signer. It never signs anything real and never sends. */
export class FakeSigner implements ReceiptSigner {
  readonly address = SENDER;
  nextNonce = 7;
  minedNonceValue = 7;
  fee = 30n * 10n ** 9n;
  gas = 300_000n;
  funds = 10n ** 18n;
  readonly prepared: PreparedTransaction[] = [];
  readonly broadcasts: string[] = [];
  /** Runs inside prepare/broadcast; throw to simulate a crash or an RPC error. */
  onPrepare: (() => Promise<void>) | undefined;
  onBroadcast: ((raw: string) => Promise<void>) | undefined;
  /** Called after a successful broadcast, e.g. to make the chain "mine" it. */
  afterBroadcast: ((hash: string) => Promise<void>) | undefined;
  private salt = 0;

  async prepare(call: { to: string; data: string }) {
    await this.onPrepare?.();
    this.salt += 1;
    const raw = `0x${keccak256(toHex(`${call.data}:${this.nextNonce}:${this.fee}`)).slice(2)}${"00".repeat(8)}`;
    const tx: PreparedTransaction = {
      hash: keccak256(raw as `0x${string}`),
      raw,
      nonce: this.nextNonce,
      gas: this.gas,
      maxFeePerGas: this.fee,
    };
    this.prepared.push(tx);
    return tx;
  }
  async broadcast(raw: string) {
    await this.onBroadcast?.(raw);
    this.broadcasts.push(raw);
    await this.afterBroadcast?.(keccak256(raw as `0x${string}`));
  }
  async balance() {
    return this.funds;
  }
  async minedNonce() {
    return this.minedNonceValue;
  }
}

/** Every column of both receipt tables except bookkeeping timestamps. */
export async function snapshot(pool: pg.Pool) {
  const receipts = await pool.query(
    `SELECT id, status, transaction_hash, block_number, block_hash, log_index,
            (confirmed_at IS NOT NULL) AS has_confirmed_at, last_error
       FROM purchase_receipts ORDER BY id`,
  );
  const txs = await pool.query(
    `SELECT transaction_hash, status, block_number, block_hash,
            (confirmed_at IS NOT NULL) AS has_confirmed_at, last_error
       FROM receipt_transactions ORDER BY transaction_hash`,
  );
  return { receipts: receipts.rows, txs: txs.rows };
}
