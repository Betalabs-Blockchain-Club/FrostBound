/**
 * Cross-process coordination for receipt work, with PostgreSQL advisory locks.
 *
 * Why locks at all: the API's loops and an external one-pass runner may run at
 * the same time, and the in-process busy flags know nothing of each other.
 * Correctness does NOT rest on these locks (the outbox's one-open-transaction
 * index, the contract's duplicate-ID refusal and the tracker's guarded writes
 * keep the data right if two passes overlap); the locks stop two passes doing
 * the same work, and so the same RPC calls and failed attempts, at once.
 *
 * Two locks, so a slow publisher pass cannot stall tracking:
 *   publisher  held for a publisher pass (API loop or runner); only one
 *              process may sign and send at a time.
 *   tracker    held for a tracker pass; only one process follows transactions
 *              at a time.
 * A publisher and a tracker may overlap: they write different state and the
 * tracker's writes are conditional (see ReceiptStore.settle).
 *
 * How: a session-level lock (`pg_try_advisory_lock(classid, objid)`, the
 * two-integer form, which cannot collide with the single-key locks the
 * migration tools use) on a DEDICATED connection. It must be a DIRECT Neon
 * connection: a pooled one (pgbouncer in transaction mode) can hand a
 * different server session to the next query, so a lock taken there is
 * neither reliably held nor released. fromUrl() refuses a "-pooler" host.
 *
 * Lifecycle: acquire → work → release. The lock is gone when the connection
 * ends, so a killed process releases it at once. While held, a heartbeat
 * (SELECT 1) every few seconds keeps the session visibly alive and reveals a
 * lost connection: the lease's `signal` aborts and the lease is `lost`. A lease
 * is also abandoned after `maxHoldMs`, so no pass can hold a lock for ever.
 *
 * No session is ever terminated: that needs privileges Neon may not grant, and
 * it is not needed. If a holder's connection is half open (the server has not
 * noticed the client is gone) its lock lingers until the server's TCP
 * keepalives notice. For the TRACKER lock only, a contender that can see the
 * holder has been silent for `staleAfterMs` (read-only look at
 * pg_stat_activity, same database, this module's application_name) runs its
 * pass WITHOUT the lock. That is safe because tracking never depended on the
 * lock (its writes are guarded). The PUBLISHER lock is never bypassed: a stuck
 * publisher lock only delays publishing, and signing stays single-writer.
 */
import pg from "pg";

export type LockName = "publisher" | "tracker";

/** "FBRC": the first key of every FrostBound receipt lock. */
export const LOCK_CLASS_ID = 0x46425243;
const OBJECT_ID: Record<LockName, number> = { publisher: 1, tracker: 2 };
export const LOCK_APPLICATION_NAME = "frostbound-receipt-lock";

export interface LockClient {
  query(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[] }>;
  end(): Promise<void>;
  on(event: "error" | "end", listener: (error?: Error) => void): unknown;
}

export interface LockOptions {
  /** How often a held lock proves its connection is alive. */
  heartbeatMs: number;
  /** A holder silent for this long is considered gone (tracker lock: bypassed). 0 = never. */
  staleAfterMs: number;
  /** A lease is abandoned after this long, whatever else happens. */
  maxHoldMs: number;
  log: (line: string) => void;
}

export const DEFAULT_LOCK_OPTIONS: LockOptions = {
  heartbeatMs: 10_000,
  staleAfterMs: 90_000,
  maxHoldMs: 15 * 60_000,
  log: (line) => console.log(line),
};

export interface Lease {
  readonly name: LockName;
  /** Aborts if the connection that holds the lock is lost. */
  readonly signal: AbortSignal;
  readonly lost: boolean;
  release(): Promise<void>;
}

export class ReceiptLocks {
  private readonly open = new Set<Lease>();

  constructor(
    private readonly connect: () => Promise<LockClient>,
    private readonly options: LockOptions = DEFAULT_LOCK_OPTIONS,
  ) {}

  /** For a direct (non-pooler) PostgreSQL URL; throws for a pooled one. */
  static fromUrl(url: string, options: Partial<LockOptions> = {}) {
    let host: string;
    try {
      host = new URL(url).hostname;
    } catch {
      throw new Error("RECEIPT_LOCK_DATABASE_URL is not a valid URL");
    }
    if (
      /-pooler(\.|$)/.test(host.split(".")[0] ?? "") &&
      !/^(localhost|127\.)/.test(host)
    )
      throw new Error(
        "RECEIPT_LOCK_DATABASE_URL must be the direct (non-pooler) connection: a pooled one cannot hold a lock",
      );
    return new ReceiptLocks(
      async () => {
        const client = new pg.Client({
          connectionString: url,
          connectionTimeoutMillis: 10_000,
          application_name: LOCK_APPLICATION_NAME,
          keepAlive: true,
        });
        // An idle session ended by the server (restart, failover, a forced
        // drop) emits "error"; with no listener that would crash the process.
        // A held lease adds its own listener that flags the lease as lost.
        client.on("error", () => undefined);
        await client.connect();
        return client;
      },
      { ...DEFAULT_LOCK_OPTIONS, ...options },
    );
  }

  /** The lease, or null if another holder has the lock. Throws if the database is unreachable. */
  async tryAcquire(name: LockName): Promise<Lease | null> {
    return (await this.attempt(name)).lease;
  }

  private async attempt(
    name: LockName,
  ): Promise<{ lease: Lease | null; staleHolder: boolean }> {
    const client = await this.connect();
    let staleHolder = false;
    const key = [LOCK_CLASS_ID, OBJECT_ID[name]];
    try {
      // Ask the server to notice a vanished client soon, where it allows it.
      for (const setting of [
        "SET tcp_keepalives_idle = 30",
        "SET tcp_keepalives_interval = 10",
        "SET tcp_keepalives_count = 3",
      ])
        await client.query(setting).catch(() => undefined);
      const got = await this.try(client, key);
      if (!got) {
        staleHolder = await this.holderIsStale(client, key);
        await client.end().catch(() => undefined);
        return { lease: null, staleHolder };
      }
    } catch (error) {
      await client.end().catch(() => undefined);
      throw error;
    }
    return { lease: this.lease(name, client, key), staleHolder: false };
  }

  /**
   * Runs `work` while holding the lock. `{ ran: false }` if someone else holds
   * it. The lock is released whether `work` returns or throws.
   */
  async runExclusive<T>(
    name: LockName,
    work: (signal: AbortSignal) => Promise<T>,
  ): Promise<{ ran: true; value: T; bypassed: boolean } | { ran: false }> {
    const { lease, staleHolder } = await this.attempt(name);
    if (!lease) {
      if (name === "tracker" && staleHolder) {
        this.options.log(
          "[receipts] the tracker lock holder has been silent; tracking without the lock",
        );
        return {
          ran: true,
          value: await work(new AbortController().signal),
          bypassed: true,
        };
      }
      return { ran: false };
    }
    try {
      return { ran: true, value: await work(lease.signal), bypassed: false };
    } finally {
      await lease.release();
    }
  }

  /** Ends every lock still held (process shutdown). */
  async close(): Promise<void> {
    await Promise.all([...this.open].map((lease) => lease.release()));
  }

  private async try(client: LockClient, key: number[]): Promise<boolean> {
    const { rows } = await client.query(
      "SELECT pg_try_advisory_lock($1::int, $2::int) AS got",
      key,
    );
    return rows[0]?.got === true;
  }

  /**
   * Read-only: is the session holding this lock idle and silent for longer
   * than `staleAfterMs`? Looks only at sessions of this database that
   * hold this very lock and carry this module's application_name, so an
   * unrelated session can never match. Ends nothing.
   */
  private async holderIsStale(
    client: LockClient,
    key: number[],
  ): Promise<boolean> {
    if (this.options.staleAfterMs <= 0) return false;
    try {
      const { rows } = await client.query(
        `SELECT 1 AS stale
           FROM pg_locks l
           JOIN pg_stat_activity a ON a.pid = l.pid
          WHERE l.locktype = 'advisory' AND l.granted
            AND l.database = (SELECT oid FROM pg_database WHERE datname = current_database())
            AND l.classid = $1::oid AND l.objid = $2::oid AND l.objsubid = 2
            AND a.pid <> pg_backend_pid()
            AND a.datname = current_database()
            AND a.application_name = $3
            AND a.state = 'idle'
            AND now() - a.state_change > ($4 || ' milliseconds')::interval`,
        [...key, LOCK_APPLICATION_NAME, String(this.options.staleAfterMs)],
      );
      return rows.length > 0;
    } catch {
      return false; // cannot look (permissions): treat the holder as alive
    }
  }

  private lease(name: LockName, client: LockClient, key: number[]): Lease {
    const controller = new AbortController();
    let lost = false;
    let released = false;
    const open = this.open;

    const lose = () => {
      if (lost || released) return;
      lost = true;
      if (timer) clearInterval(timer);
      controller.abort();
      this.options.log(`[receipts] lost the ${name} lock (connection ended)`);
      void client.end().catch(() => undefined);
    };
    client.on("error", lose);
    client.on("end", lose);
    const timer: NodeJS.Timeout = setInterval(() => {
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("heartbeat timed out")),
          this.options.heartbeatMs,
        ).unref(),
      );
      void Promise.race([client.query("SELECT 1"), timeout]).catch(lose);
    }, this.options.heartbeatMs);
    timer.unref();
    const limit = setTimeout(lose, this.options.maxHoldMs);
    limit.unref();

    const lease: Lease = {
      name,
      signal: controller.signal,
      get lost() {
        return lost;
      },
      async release() {
        if (released) return;
        released = true;
        if (timer) clearInterval(timer);
        clearTimeout(limit);
        open.delete(lease);
        if (!lost)
          await client
            .query("SELECT pg_advisory_unlock($1::int, $2::int)", key)
            .catch(() => undefined);
        await client.end().catch(() => undefined);
      },
    };
    open.add(lease);
    return lease;
  }
}

/**
 * How the API's loops run a pass: plainly when no lock is configured (the
 * behaviour before coordination existed), otherwise only while holding the
 * lock. Resolves false if another process held it and the pass was skipped;
 * rejects if the lock cannot be taken (database unreachable), which skips the
 * pass too.
 */
export async function exclusivePass(
  locks: ReceiptLocks | undefined,
  name: LockName,
  pass: (signal?: AbortSignal) => Promise<unknown>,
): Promise<boolean> {
  if (!locks) {
    await pass();
    return true;
  }
  return (await locks.runExclusive(name, pass)).ran;
}
