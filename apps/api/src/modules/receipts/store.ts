/**
 * Receipts in PostgreSQL; see migrations/0010_purchase_receipts.sql and
 * 0011_receipt_publishing.sql.
 */
import type { Pool, PoolClient } from "pg";

export interface ReceiptRow {
  id: string;
  kind: "purchase" | "refund";
  sourcePurchaseId: string;
  parentId: string | null;
  playerId: string;
  itemId: string;
  playerReference: string;
  itemReference: string;
  snowflakes: number;
  occurredAt: Date;
  schemaVersion: number;
  /** queued is pending; submitted and failed belonged to the old worker. */
  status: "queued" | "submitted" | "confirming" | "confirmed" | "failed";
  contractAddress: string | null;
  sender: string | null;
  transactionHash: string | null;
  blockNumber: number | null;
  blockHash: string | null;
  logIndex: number | null;
  lastError: string | null;
  confirmedAt: Date | null;
  createdAt: Date;
}

const COLUMNS = {
  id: "id",
  kind: "kind",
  sourcePurchaseId: "source_purchase_id",
  parentId: "parent_id",
  playerId: "player_id",
  itemId: "item_id",
  playerReference: "player_reference",
  itemReference: "item_reference",
  snowflakes: "snowflakes",
  occurredAt: "occurred_at",
  schemaVersion: "schema_version",
  status: "status",
  contractAddress: "contract_address",
  sender: "sender",
  transactionHash: "transaction_hash",
  blockNumber: "block_number",
  blockHash: "block_hash",
  logIndex: "log_index",
  lastError: "last_error",
  confirmedAt: "confirmed_at",
  createdAt: "created_at",
} as const satisfies Record<keyof ReceiptRow, string>;

/** `SELECT` list naming every column of `alias` after its field. */
export const receiptColumns = (alias: string, prefix = "") =>
  Object.entries(COLUMNS)
    .map(([field, column]) => `${alias}.${column} AS "${prefix}${field}"`)
    .join(", ");

export function toReceipt(
  row: Record<string, unknown>,
  prefix = "",
): ReceiptRow {
  return Object.fromEntries(
    Object.keys(COLUMNS).map((field) => {
      const value = row[`${prefix}${field}`];
      if (value === null || value === undefined) return [field, null];
      // bigint columns arrive as text.
      return [field, field === "blockNumber" ? Number(value) : value];
    }),
  ) as unknown as ReceiptRow;
}

export interface TransactionRow {
  transactionHash: string;
  contractAddress: string;
  sender: string;
  status: "confirming" | "confirmed" | "failed" | "dropped";
  receiptCount: number;
  blockNumber: number | null;
  blockHash: string | null;
  gasUsed: bigint | null;
  effectiveGasPrice: bigint | null;
  submittedAt: Date;
  confirmedAt: Date | null;
  lastSeenAt: Date | null;
  lastError: string | null;
}

const TX_COLUMNS = `transaction_hash, contract_address, sender, status,
  receipt_count, block_number, block_hash, gas_used, effective_gas_price,
  submitted_at, confirmed_at, last_seen_at, last_error`;

interface RawTransactionRow {
  transaction_hash: string;
  contract_address: string;
  sender: string;
  status: TransactionRow["status"];
  receipt_count: number;
  block_number: string | number | null;
  block_hash: string | null;
  gas_used: string | number | null;
  effective_gas_price: string | number | null;
  submitted_at: Date;
  confirmed_at: Date | null;
  last_seen_at: Date | null;
  last_error: string | null;
}

function toTransaction(row: RawTransactionRow): TransactionRow {
  return {
    transactionHash: row.transaction_hash,
    contractAddress: row.contract_address,
    sender: row.sender,
    status: row.status,
    receiptCount: row.receipt_count,
    blockNumber: row.block_number === null ? null : Number(row.block_number),
    blockHash: row.block_hash,
    gasUsed: row.gas_used === null ? null : BigInt(row.gas_used),
    effectiveGasPrice:
      row.effective_gas_price === null ? null : BigInt(row.effective_gas_price),
    submittedAt: row.submitted_at,
    confirmedAt: row.confirmed_at,
    lastSeenAt: row.last_seen_at,
    lastError: row.last_error,
  };
}

/** One published transaction and what it records, with nothing personal. */
export interface PublicTransactionRow {
  transactionHash: string;
  status: "confirming" | "confirmed" | "failed";
  blockNumber: number | null;
  submittedAt: Date;
  confirmedAt: Date | null;
  /** `submittedAt` as exact text, for paging. */
  cursorAt: string;
  purchases: number;
  refunds: number;
  snowflakes: number;
}

export interface ContractRow {
  address: string;
  transactionHash: string;
  deployer: string;
  blockNumber: number;
  createdAt: Date;
}

/** What publishing one receipt records about its event. */
export interface PublishedEvent {
  id: string;
  logIndex: number;
}

export interface OutboxRow {
  transactionHash: string;
  sender: string;
  contractAddress: string;
  nonce: number;
  rawTransaction: string;
  receiptIds: string[];
  status: "signed" | "broadcast" | "recorded" | "reverted" | "dropped";
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface RawOutboxRow {
  transaction_hash: string;
  sender: string;
  contract_address: string;
  nonce: string | number;
  raw_transaction: string;
  receipt_ids: string[];
  status: OutboxRow["status"];
  attempts: number;
  last_error: string | null;
  created_at: Date;
  updated_at: Date;
}

function toOutbox(row: RawOutboxRow): OutboxRow {
  return {
    transactionHash: row.transaction_hash,
    sender: row.sender,
    contractAddress: row.contract_address,
    nonce: Number(row.nonce),
    rawTransaction: row.raw_transaction,
    receiptIds: row.receipt_ids,
    status: row.status,
    attempts: row.attempts,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class ReceiptStore {
  constructor(private readonly pool: Pool) {}

  private async select(rest: string, values: unknown[]): Promise<ReceiptRow[]> {
    const found = await this.pool.query(
      `SELECT ${receiptColumns("r")} FROM purchase_receipts r ${rest}`,
      values,
    );
    return found.rows.map((row) => toReceipt(row));
  }

  async get(id: string): Promise<ReceiptRow | undefined> {
    return (await this.select("WHERE r.id = $1", [id]))[0];
  }

  getMany(ids: string[]) {
    return this.select("WHERE r.id = ANY($1::text[])", [ids]);
  }

  /** Pending receipts, oldest first. A refund waits for its purchase. */
  async listPending(limit: number): Promise<{
    rows: (ReceiptRow & { parentConfirmed: boolean })[];
    total: number;
  }> {
    const found = await this.pool.query(
      `SELECT ${receiptColumns("r")},
              (r.parent_id IS NULL OR p.status = 'confirmed') AS "parentConfirmed"
       FROM purchase_receipts r
       LEFT JOIN purchase_receipts p ON p.id = r.parent_id
       WHERE r.status = 'queued'
       ORDER BY r.created_at, r.id LIMIT $1`,
      [limit],
    );
    const total = await this.pool.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM purchase_receipts WHERE status = 'queued'",
    );
    return {
      rows: found.rows.map((row) => ({
        ...toReceipt(row),
        parentConfirmed: row.parentConfirmed,
      })),
      total: total.rows[0]!.n,
    };
  }

  /** The receipts one transaction published, in log order. */
  rowsOf(hash: string) {
    return this.select(
      "WHERE r.transaction_hash = $1 ORDER BY r.log_index, r.id",
      [hash],
    );
  }

  async getTransaction(hash: string): Promise<TransactionRow | undefined> {
    const found = await this.pool.query(
      `SELECT ${TX_COLUMNS} FROM receipt_transactions WHERE transaction_hash = $1`,
      [hash],
    );
    return found.rows[0] ? toTransaction(found.rows[0]) : undefined;
  }

  /**
   * The transactions the Observatory shows, newest first, with what each
   * records. Dropped transactions never reached the chain, so they are left
   * out. Pages by (time, hash); the time is exact to the microsecond.
   */
  async publicTransactions(options: {
    limit: number;
    status?: "pending" | "confirmed" | "failed" | undefined;
    after?: { at: string; hash: string } | undefined;
    /** Only this transaction. */
    hash?: string | undefined;
  }): Promise<PublicTransactionRow[]> {
    const values: unknown[] = [];
    const where = ["t.status <> 'dropped'"];
    const param = (value: unknown) => `$${values.push(value)}`;
    if (options.hash)
      where.push(`t.transaction_hash = ${param(options.hash.toLowerCase())}`);
    if (options.status)
      where.push(
        `t.status = ${param(options.status === "pending" ? "confirming" : options.status)}`,
      );
    if (options.after) {
      const at = param(options.after.at);
      const hash = param(options.after.hash);
      where.push(
        `(t.submitted_at, t.transaction_hash) < (${at}::timestamptz, ${hash})`,
      );
    }
    const limit = param(options.limit);
    const found = await this.pool.query(
      `SELECT t.transaction_hash, t.status, t.block_number, t.confirmed_at,
          t.submitted_at,
          to_char(t.submitted_at AT TIME ZONE 'UTC',
            'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS submitted_cursor,
          COUNT(r.id) FILTER (WHERE r.kind = 'purchase') AS purchases,
          COUNT(r.id) FILTER (WHERE r.kind = 'refund') AS refunds,
          COALESCE(SUM(r.snowflakes) FILTER (WHERE r.kind = 'purchase'), 0)
            AS snowflakes
         FROM receipt_transactions t
         LEFT JOIN purchase_receipts r
           ON r.transaction_hash = t.transaction_hash
        WHERE ${where.join(" AND ")}
        GROUP BY t.transaction_hash
        ORDER BY t.submitted_at DESC, t.transaction_hash DESC
        LIMIT ${limit}`,
      values,
    );
    return found.rows.map((row) => ({
      transactionHash: row.transaction_hash,
      status: row.status,
      blockNumber: row.block_number === null ? null : Number(row.block_number),
      submittedAt: row.submitted_at,
      confirmedAt: row.confirmed_at,
      cursorAt: row.submitted_cursor,
      purchases: Number(row.purchases),
      refunds: Number(row.refunds),
      snowflakes: Number(row.snowflakes),
    }));
  }

  async recentTransactions(limit: number): Promise<TransactionRow[]> {
    const found = await this.pool.query(
      `SELECT ${TX_COLUMNS} FROM receipt_transactions
       ORDER BY submitted_at DESC LIMIT $1`,
      [limit],
    );
    return found.rows.map(toTransaction);
  }

  /**
   * Transactions still gathering confirmations, and those confirmed recently
   * enough for a reorganisation to undo; the longest unchecked first.
   */
  async listTracked(afterBlock: number, limit: number) {
    const found = await this.pool.query(
      `SELECT ${TX_COLUMNS} FROM receipt_transactions
       WHERE status = 'confirming'
          OR (status = 'confirmed' AND block_number > $1)
       ORDER BY last_checked_at NULLS FIRST, submitted_at LIMIT $2`,
      [afterBlock, limit],
    );
    return found.rows.map(toTransaction);
  }

  /**
   * Is there anything a tracker pass could act on? True when a transaction is
   * still confirming, or one was submitted within `recentMs` (a confirmed one
   * is re-checked only for the reorganisation window, 256 blocks, minutes on
   * Amoy, so a day is very conservative). Lets a scheduled run skip the RPC
   * when idle. A wrong "true" costs one RPC call; it never answers "false"
   * for a transaction the tracker would follow.
   */
  async hasTrackable(recentMs = 24 * 3_600_000): Promise<boolean> {
    const found = await this.pool.query(
      `SELECT EXISTS (
         SELECT 1 FROM receipt_transactions
          WHERE status = 'confirming'
             OR (status = 'confirmed'
                 AND submitted_at > now() - ($1 || ' milliseconds')::interval)
       ) AS yes`,
      [String(recentMs)],
    );
    return found.rows[0]?.yes === true;
  }

  async counts(): Promise<Record<string, number>> {
    const found = await this.pool.query<{ status: string; n: number }>(
      "SELECT status, count(*)::int AS n FROM purchase_receipts GROUP BY status",
    );
    return Object.fromEntries(found.rows.map((row) => [row.status, row.n]));
  }

  /**
   * Attaches `events` to a transaction, all or none. A receipt that is no
   * longer pending (published by a rival request, say) fails the lot, so no
   * receipt can be published twice.
   */
  async publish(options: {
    transactionHash: string;
    contractAddress: string;
    sender: string;
    events: PublishedEvent[];
    status: "confirming" | "confirmed";
    blockNumber: number;
    blockHash: string;
    gasUsed: bigint;
    effectiveGasPrice: bigint;
    now: Date;
  }): Promise<"published" | "already-published"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const ids = options.events.map((event) => event.id).sort();
      const locked = await client.query<{
        id: string;
        status: string;
        transaction_hash: string | null;
      }>(
        `SELECT id, status, transaction_hash FROM purchase_receipts
         WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE`,
        [ids],
      );
      if (locked.rowCount !== ids.length) {
        await client.query("ROLLBACK");
        return "already-published";
      }
      if (
        locked.rows.some(
          (row) =>
            row.status !== "queued" &&
            row.transaction_hash !== options.transactionHash,
        )
      ) {
        await client.query("ROLLBACK");
        return "already-published";
      }
      const confirmed = options.status === "confirmed";
      await client.query(
        `INSERT INTO receipt_transactions
           (transaction_hash, contract_address, sender, status, receipt_count,
            block_number, block_hash, gas_used, effective_gas_price,
            submitted_at, confirmed_at, last_seen_at, last_checked_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $10, $10)
         ON CONFLICT (transaction_hash) DO UPDATE
         SET status = $4, receipt_count = $5, block_number = $6, block_hash = $7,
             last_error = NULL,
             confirmed_at = $11, last_seen_at = $10, last_checked_at = $10,
             updated_at = now()`,
        [
          options.transactionHash,
          options.contractAddress,
          options.sender,
          options.status,
          options.events.length,
          options.blockNumber,
          options.blockHash,
          options.gasUsed.toString(),
          options.effectiveGasPrice.toString(),
          options.now,
          confirmed ? options.now : null,
        ],
      );
      for (const event of options.events)
        await client.query(
          `UPDATE purchase_receipts
           SET status = $2, contract_address = $3, sender = $4,
               transaction_hash = $5, block_number = $6, block_hash = $7,
               log_index = $8, confirmed_at = $9, last_error = NULL,
               updated_at = now()
           WHERE id = $1`,
          [
            event.id,
            options.status,
            options.contractAddress,
            options.sender,
            options.transactionHash,
            options.blockNumber,
            options.blockHash,
            event.logIndex,
            confirmed ? options.now : null,
          ],
        );
      await client.query("COMMIT");
      return "published";
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Where a tracked transaction stands now, receipts and all.
   *
   * The write is conditional, so a slow or repeated pass can never move the
   * record backwards (several trackers may run at once, in one process or
   * many): it applies only to a live (confirming or confirmed) transaction,
   * only if no newer observation has been stored, and never lowers a
   * confirmed transaction to confirming for the very same block (a node that
   * is merely behind reports fewer confirmations). A different block is a real
   * reorganisation and is followed. Returns false when nothing was applied.
   */
  async settle(
    hash: string,
    change: {
      status: "confirming" | "confirmed";
      blockNumber: number;
      blockHash: string;
      logs: { id: string; logIndex: number }[];
      gasUsed: bigint;
      effectiveGasPrice: bigint;
      now: Date;
    },
  ): Promise<boolean> {
    let applied = false;
    await this.inTransaction(async (client) => {
      const confirmed = change.status === "confirmed";
      const updated = await client.query(
        `UPDATE receipt_transactions
         SET status = $2, block_number = $3, block_hash = $4, gas_used = $5,
             effective_gas_price = $6, last_error = NULL, last_seen_at = $7,
             last_checked_at = $7, updated_at = now(),
             confirmed_at = CASE WHEN $8 THEN COALESCE(confirmed_at, $7) END
         WHERE transaction_hash = $1
           AND status IN ('confirming', 'confirmed')
           AND (last_checked_at IS NULL OR last_checked_at <= $7)
           AND NOT ($2 = 'confirming' AND status = 'confirmed' AND block_hash = $4)`,
        [
          hash,
          change.status,
          change.blockNumber,
          change.blockHash,
          change.gasUsed.toString(),
          change.effectiveGasPrice.toString(),
          change.now,
          confirmed,
        ],
      );
      if (updated.rowCount === 0) return;
      applied = true;
      for (const log of change.logs)
        await client.query(
          `UPDATE purchase_receipts
           SET status = $2, block_number = $3, block_hash = $4, log_index = $5,
               confirmed_at = CASE WHEN $6 THEN COALESCE(confirmed_at, $7) END,
               last_error = NULL, updated_at = now()
           WHERE id = $1 AND transaction_hash = $8`,
          [
            log.id,
            change.status,
            change.blockNumber,
            change.blockHash,
            log.logIndex,
            confirmed,
            change.now,
            hash,
          ],
        );
    });
    return applied;
  }

  /**
   * The chain no longer shows the transaction: its receipts are pending again.
   * Applies once, to a live transaction, and not over a newer observation.
   */
  async release(
    hash: string,
    status: "failed" | "dropped",
    reason: string,
    now: Date,
  ): Promise<boolean> {
    let applied = false;
    await this.inTransaction(async (client) => {
      const updated = await client.query(
        `UPDATE receipt_transactions
         SET status = $2, last_error = $3, last_checked_at = $4,
             block_number = NULL, block_hash = NULL, confirmed_at = NULL,
             updated_at = now()
         WHERE transaction_hash = $1
           AND status IN ('confirming', 'confirmed')
           AND (last_checked_at IS NULL OR last_checked_at <= $4)`,
        [hash, status, reason, now],
      );
      if (updated.rowCount === 0) return;
      applied = true;
      await client.query(
        `UPDATE purchase_receipts
         SET status = 'queued', transaction_hash = NULL, block_number = NULL,
             block_hash = NULL, log_index = NULL, confirmed_at = NULL,
             contract_address = NULL, sender = NULL, last_error = $2,
             updated_at = now()
         WHERE transaction_hash = $1`,
        [hash, reason],
      );
    });
    return applied;
  }

  /**
   * The chain could not be asked, or does not show the transaction yet. It
   * only annotates a live transaction and never over a newer observation.
   */
  async note(hash: string, error: string | null, now: Date, seen = false) {
    await this.pool.query(
      `UPDATE receipt_transactions
       SET last_error = $2, last_checked_at = $3, updated_at = now(),
           last_seen_at = CASE WHEN $4 THEN $3 ELSE last_seen_at END
       WHERE transaction_hash = $1
         AND status IN ('confirming', 'confirmed')
         AND (last_checked_at IS NULL OR last_checked_at <= $3)`,
      [hash, error, now, seen],
    );
  }

  /** A transaction the chain has moved out of its block, pending a new one. */
  async unconfirm(hash: string, reason: string, now: Date): Promise<boolean> {
    let applied = false;
    await this.inTransaction(async (client) => {
      const updated = await client.query(
        `UPDATE receipt_transactions
         SET status = 'confirming', block_number = NULL, block_hash = NULL,
             confirmed_at = NULL, last_error = $2, last_checked_at = $3,
             updated_at = now()
         WHERE transaction_hash = $1
           AND status IN ('confirming', 'confirmed')
           AND (last_checked_at IS NULL OR last_checked_at <= $3)`,
        [hash, reason, now],
      );
      if (updated.rowCount === 0) return;
      applied = true;
      await client.query(
        `UPDATE purchase_receipts
         SET status = 'confirming', block_number = NULL, block_hash = NULL,
             confirmed_at = NULL, last_error = $2, updated_at = now()
         WHERE transaction_hash = $1`,
        [hash, reason],
      );
    });
    return applied;
  }

  async latestContract(): Promise<ContractRow | undefined> {
    const found = await this.pool.query(
      `SELECT address, transaction_hash, deployer, block_number, created_at
       FROM chain_contracts WHERE name = 'purchase_receipt'
       ORDER BY id DESC LIMIT 1`,
    );
    const row = found.rows[0];
    return row
      ? {
          address: row.address,
          transactionHash: row.transaction_hash,
          deployer: row.deployer,
          blockNumber: Number(row.block_number),
          createdAt: row.created_at,
        }
      : undefined;
  }

  async saveContract(contract: {
    address: string;
    transactionHash: string;
    deployer: string;
    blockNumber: number;
    runtimeCodeHash: string;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO chain_contracts
         (name, address, transaction_hash, deployer, block_number, runtime_code_hash)
       VALUES ('purchase_receipt', $1, $2, $3, $4, $5)
       ON CONFLICT (transaction_hash) DO NOTHING`,
      [
        contract.address,
        contract.transactionHash,
        contract.deployer,
        contract.blockNumber,
        contract.runtimeCodeHash,
      ],
    );
  }

  /** The publisher's one unresolved transaction, if there is one. */
  async outboxOpen(sender: string): Promise<OutboxRow | undefined> {
    const found = await this.pool.query(
      `SELECT * FROM receipt_publisher_outbox
       WHERE sender = $1 AND status IN ('signed', 'broadcast')`,
      [sender],
    );
    return found.rows[0] ? toOutbox(found.rows[0]) : undefined;
  }

  /** Throws if the account already has an unresolved transaction. */
  async outboxAdd(row: {
    transactionHash: string;
    sender: string;
    contractAddress: string;
    nonce: number;
    rawTransaction: string;
    receiptIds: string[];
    maxFeePerGas: bigint;
    gasLimit: bigint;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO receipt_publisher_outbox
         (transaction_hash, sender, contract_address, nonce, raw_transaction,
          receipt_ids, max_fee_per_gas, gas_limit, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'signed')`,
      [
        row.transactionHash,
        row.sender,
        row.contractAddress,
        row.nonce,
        row.rawTransaction,
        row.receiptIds,
        row.maxFeePerGas.toString(),
        row.gasLimit.toString(),
      ],
    );
  }

  async outboxMark(
    hash: string,
    status: OutboxRow["status"],
    error: string | null = null,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE receipt_publisher_outbox
       SET status = $2, last_error = $3,
           attempts = attempts + (CASE WHEN $2 = 'broadcast' THEN 1 ELSE 0 END),
           updated_at = now()
       WHERE transaction_hash = $1`,
      [hash, status, error],
    );
  }

  /** Records a failed attempt without changing the status. */
  async outboxNote(hash: string, error: string): Promise<void> {
    await this.pool.query(
      `UPDATE receipt_publisher_outbox
       SET last_error = $2, attempts = attempts + 1, updated_at = now()
       WHERE transaction_hash = $1`,
      [hash, error.slice(0, 300)],
    );
  }

  async outboxCountSince(sender: string, since: Date): Promise<number> {
    const found = await this.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM receipt_publisher_outbox
       WHERE sender = $1 AND created_at >= $2`,
      [sender, since],
    );
    return found.rows[0]!.n;
  }

  private async inTransaction(work: (client: PoolClient) => Promise<void>) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await work(client);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
