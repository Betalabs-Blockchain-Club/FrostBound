/**
 * The advisory locks against a real local PostgreSQL: atomic acquisition,
 * release on every path, a killed process, a lost connection, a silent holder.
 * Skipped unless RECEIPTS_TEST_ADMIN_URL points at a loopback PostgreSQL.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  exclusivePass,
  ReceiptLocks,
  LOCK_APPLICATION_NAME,
  LOCK_CLASS_ID,
} from "./coordination.js";
import {
  adminUrl,
  createTestDatabase,
  type TestDatabase,
} from "./receiptTestKit.js";

const FAST = {
  heartbeatMs: 50,
  staleAfterMs: 0,
  maxHoldMs: 600_000,
  log: () => undefined,
};
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
async function until(check: () => Promise<boolean>, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await sleep(25);
  }
  return false;
}

describe.skipIf(!adminUrl)("receipt advisory locks on a local database", () => {
  let db: TestDatabase;
  let pool: pg.Pool;
  const make = (options: Partial<typeof FAST> = {}) =>
    ReceiptLocks.fromUrl(db.url, { ...FAST, ...options });
  const held = async () =>
    (
      await pool.query(
        `SELECT count(*)::int AS n FROM pg_locks WHERE locktype='advisory' AND granted AND classid = ${LOCK_CLASS_ID} AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
      )
    ).rows[0].n as number;

  beforeAll(async () => {
    db = await createTestDatabase();
    pool = db.pool();
  });
  afterAll(async () => db?.drop());

  it("is exclusive per lock, independent between the two locks, and free again after release", async () => {
    const a = make();
    const b = make();
    const first = await a.tryAcquire("publisher");
    expect(first).not.toBeNull();
    expect(await b.tryAcquire("publisher")).toBeNull();
    const other = await b.tryAcquire("tracker"); // a different lock
    expect(other).not.toBeNull();
    await first!.release();
    const again = await b.tryAcquire("publisher");
    expect(again).not.toBeNull();
    await again!.release();
    await other!.release();
    expect(await held()).toBe(0);
  });

  it("is atomic: eight simultaneous attempts, exactly one winner", async () => {
    const holders = Array.from({ length: 8 }, () => make());
    const results = await Promise.all(
      holders.map((h) => h.tryAcquire("publisher")),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    await Promise.all(results.map((r) => r?.release()));
    expect(await held()).toBe(0);
  });

  it("releases when the work throws, and when it returns", async () => {
    const locks = make();
    await expect(
      locks.runExclusive("tracker", async () => {
        throw new Error("pass failed");
      }),
    ).rejects.toThrow("pass failed");
    expect(await held()).toBe(0);
    expect(await locks.runExclusive("tracker", async () => 5)).toEqual({
      ran: true,
      value: 5,
      bypassed: false,
    });
    expect(await held()).toBe(0);
  });

  it("does not collide with the migration tools' single-key locks", async () => {
    const other = await pool.connect();
    try {
      await other.query("SELECT pg_advisory_lock(81746231)");
      await other.query("SELECT pg_advisory_lock(81746232)");
      const lease = await make().tryAcquire("publisher");
      expect(lease).not.toBeNull();
      await lease!.release();
    } finally {
      await other.query("SELECT pg_advisory_unlock_all()");
      other.release();
    }
  });

  it("close() ends every lock still held", async () => {
    const locks = make();
    await locks.tryAcquire("publisher");
    await locks.tryAcquire("tracker");
    expect(await held()).toBe(2);
    await locks.close();
    expect(await held()).toBe(0);
  });

  it("a lost connection frees the lock, flags the lease and aborts its signal", async () => {
    const holder = make();
    const lease = (await holder.tryAcquire("publisher"))!;
    await pool.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = $1 AND datname = current_database()",
      [LOCK_APPLICATION_NAME],
    );
    expect(await until(async () => lease.lost)).toBe(true);
    expect(lease.signal.aborted).toBe(true);
    const next = await make().tryAcquire("publisher");
    expect(next).not.toBeNull();
    await next!.release();
    await lease.release(); // safe after loss
  });

  it("never terminates a session: a silent TRACKER holder is bypassed, a live one never, and the publisher lock never", async () => {
    const silent = ReceiptLocks.fromUrl(db.url, {
      ...FAST,
      heartbeatMs: 1_000_000,
    });
    const lease = (await silent.tryAcquire("tracker"))!;
    const contender = make({ staleAfterMs: 300 });
    expect(await contender.runExclusive("tracker", async () => 1)).toEqual({
      ran: false,
    }); // not stale yet
    await sleep(450);
    expect(await contender.runExclusive("tracker", async () => 2)).toEqual({
      ran: true,
      value: 2,
      bypassed: true,
    });
    expect(lease.lost).toBe(false); // the holder's session was left alone
    expect(
      await pool
        .query(
          "SELECT 1 FROM pg_stat_activity WHERE application_name = $1 AND datname = current_database()",
          [LOCK_APPLICATION_NAME],
        )
        .then((r) => r.rowCount),
    ).toBeGreaterThan(0);
    await lease.release();

    const slowPublisher = ReceiptLocks.fromUrl(db.url, {
      ...FAST,
      heartbeatMs: 1_000_000,
    });
    const held = (await slowPublisher.tryAcquire("publisher"))!;
    await sleep(450);
    expect(
      await make({ staleAfterMs: 300 }).runExclusive(
        "publisher",
        async () => 3,
      ),
    ).toEqual({ ran: false });
    await held.release();

    const live = make({ heartbeatMs: 50 });
    const alive = (await live.tryAcquire("tracker"))!;
    await sleep(450);
    expect(
      await make({ staleAfterMs: 300 }).runExclusive("tracker", async () => 4),
    ).toEqual({ ran: false });
    await alive.release();
  });

  it("an unrelated session cannot be mistaken for a holder", async () => {
    const other = await pool.connect();
    try {
      await other.query("SET application_name = 'something-else'");
      await other.query("SELECT pg_advisory_lock($1::int, 2)", [LOCK_CLASS_ID]);
      await sleep(450);
      // The lock is busy, but its holder is not ours: no bypass.
      expect(
        await make({ staleAfterMs: 300 }).runExclusive(
          "tracker",
          async () => 1,
        ),
      ).toEqual({ ran: false });
    } finally {
      await other.query("SELECT pg_advisory_unlock_all()");
      other.release();
    }
  });

  it("no lease outlives maxHoldMs", async () => {
    const lease = (await make({ maxHoldMs: 200 }).tryAcquire("publisher"))!;
    expect(await until(async () => lease.lost)).toBe(true);
    expect(lease.signal.aborted).toBe(true);
    const next = await make().tryAcquire("publisher");
    expect(next).not.toBeNull();
    await next!.release();
  });

  it("refuses a pooled connection string and a malformed one", () => {
    expect(() =>
      ReceiptLocks.fromUrl(
        "postgres://u:p@ep-x-pooler.ap-southeast-1.aws.neon.tech/db",
      ),
    ).toThrow(/direct/);
    expect(() => ReceiptLocks.fromUrl("not a url")).toThrow(/valid URL/);
    expect(() =>
      ReceiptLocks.fromUrl(
        "postgres://u:p@ep-x.ap-southeast-1.aws.neon.tech/db",
      ),
    ).not.toThrow();
  });

  it("an unreachable database rejects the attempt and holds nothing", async () => {
    const dead = ReceiptLocks.fromUrl("postgres://u:p@127.0.0.1:1/none", FAST);
    await expect(dead.tryAcquire("publisher")).rejects.toThrow();
    await expect(
      exclusivePass(dead, "publisher", async () => undefined),
    ).rejects.toThrow();
  });

  it("exclusivePass runs plainly without locks, and skips when the lock is held", async () => {
    let ran = 0;
    expect(
      await exclusivePass(undefined, "tracker", async () => void (ran += 1)),
    ).toBe(true);
    const locks = make();
    const holder = (await make().tryAcquire("tracker"))!;
    expect(
      await exclusivePass(locks, "tracker", async () => void (ran += 1)),
    ).toBe(false);
    await holder.release();
    expect(
      await exclusivePass(locks, "tracker", async () => void (ran += 1)),
    ).toBe(true);
    expect(ran).toBe(2);
  });

  describe("a separate operating-system process", () => {
    const fixture = fileURLToPath(
      new URL("./lockHolder.fixture.ts", import.meta.url),
    );
    const start = (name: string) => {
      const child = spawn(
        process.execPath,
        ["--import", "tsx", fixture, db.url, name],
        {
          cwd: fileURLToPath(new URL("../../../", import.meta.url)),
          stdio: ["ignore", "pipe", "ignore"],
        },
      );
      const said = new Promise<string>((done) => {
        child.stdout.once("data", (chunk) => done(String(chunk).trim()));
        child.once("exit", () => done("EXIT"));
      });
      return { child, said };
    };

    it("two processes starting together: one gets the lock, the other is told it is busy", async () => {
      const a = start("publisher");
      const b = start("publisher");
      const said = (await Promise.all([a.said, b.said])).sort();
      expect(said).toEqual(["BUSY", "LOCKED"]);
      a.child.kill("SIGKILL");
      b.child.kill("SIGKILL");
      expect(await until(async () => (await held()) === 0)).toBe(true);
    });

    it("a process killed while holding the lock releases it at once", async () => {
      const holder = start("tracker");
      expect(await holder.said).toBe("LOCKED");
      expect(await make().tryAcquire("tracker")).toBeNull();
      holder.child.kill("SIGKILL");
      expect(
        await until(
          async () =>
            await make()
              .tryAcquire("tracker")
              .then(async (l) => {
                await l?.release();
                return l !== null;
              }),
        ),
      ).toBe(true);
    });
  });
});
