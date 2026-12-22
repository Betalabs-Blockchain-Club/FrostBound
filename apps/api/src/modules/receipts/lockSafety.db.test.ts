/**
 * Safety of the tracker-lock bypass and of lease expiry. The bypass lets a
 * second tracker pass run while a holder looks dead. These tests prove that
 * running two tracker passes at once, including a resumed stale one, can never
 * regress receipt state, and that no pass can outlive its lease legitimately.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_CYCLE, main, MAX_RUN_MS } from "../../jobs/receipts.js";
import {
  DEFAULT_LOCK_OPTIONS,
  LOCK_APPLICATION_NAME,
  ReceiptLocks,
} from "./coordination.js";
import {
  adminUrl,
  CONTRACT,
  createTestDatabase,
  FakeChain,
  hashOf,
  minedFor,
  queueReceipt,
  SENDER,
  type TestDatabase,
} from "./receiptTestKit.js";
import { DEFAULT_TRACKER_OPTIONS, ReceiptTracker } from "./tracker.js";
import type { ReceiptStore } from "./store.js";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const quiet = {
  staleAfterMs: 300,
  heartbeatMs: 50,
  maxHoldMs: 600_000,
  log: () => undefined,
};

describe.skipIf(!adminUrl)("tracker-lock bypass and lease safety", () => {
  let db: TestDatabase;
  let pool: pg.Pool;
  let store: ReceiptStore;

  const tracker = (chain: FakeChain) =>
    new ReceiptTracker(db.store(), chain, {
      ...DEFAULT_TRACKER_OPTIONS,
      minConfirmations: 5,
    });
  const seed = async (tag: string, count = 1) => {
    const ids: string[] = [];
    for (let i = 0; i < count; i += 1) ids.push(await queueReceipt(pool));
    const rows = await store.getMany(ids);
    await store.publish({
      transactionHash: hashOf(tag),
      contractAddress: CONTRACT,
      sender: SENDER,
      events: rows.map((r, i) => ({ id: r.id, logIndex: i })),
      status: "confirming",
      blockNumber: 500,
      blockHash: hashOf("block-500"),
      gasUsed: 1n,
      effectiveGasPrice: 1n,
      now: new Date(),
    });
    return { ids, rows, hash: hashOf(tag) };
  };
  const state = async (hash: string, ids: string[]) => ({
    tx: (await store.getTransaction(hash))!.status,
    receipts: (await store.getMany(ids)).map((r) => r.status),
  });

  beforeAll(async () => {
    db = await createTestDatabase();
    pool = db.pool();
    store = db.store();
  });
  afterAll(async () => db?.drop());
  beforeEach(async () => {
    await pool.query(
      "TRUNCATE purchase_receipts, receipt_transactions, receipt_publisher_outbox, cottage_decoration_purchases CASCADE",
    );
  });

  it(
    "a really paused (SIGSTOP) holder is bypassed for tracking, never for publishing, and its resumption changes nothing",
    { timeout: 30_000 },
    async () => {
      const fixture = fileURLToPath(
        new URL("./lockHolder.fixture.ts", import.meta.url),
      );
      const cwd = fileURLToPath(new URL("../../../", import.meta.url));
      const child = (name: string) =>
        new Promise<{
          pid: number;
          stop: () => void;
          cont: () => void;
          kill: () => void;
        }>((resolve, reject) => {
          const p = spawn(
            process.execPath,
            ["--import", "tsx", fixture, db.url, name],
            { cwd, stdio: ["ignore", "pipe", "ignore"] },
          );
          p.once("error", reject);
          p.stdout.on("data", (d: Buffer) => {
            if (String(d).includes("LOCKED"))
              resolve({
                pid: p.pid!,
                stop: () => p.kill("SIGSTOP"),
                cont: () => p.kill("SIGCONT"),
                kill: () => p.kill("SIGKILL"),
              });
          });
        });
      const trackerHolder = await child("tracker");
      const publisherHolder = await child("publisher");
      try {
        trackerHolder.stop(); // paused: alive, its connection open, but silent
        publisherHolder.stop();
        await sleep(700);
        const { ids, rows, hash } = await seed("paused");
        const chain = new FakeChain();
        chain.set(hash, minedFor(hash, rows, { confirmations: 9 }));
        const contender = ReceiptLocks.fromUrl(db.url, quiet);
        const t = await contender.runExclusive("tracker", () =>
          tracker(chain).run(),
        );
        expect(t).toMatchObject({ ran: true, bypassed: true });
        expect(await state(hash, ids)).toEqual({
          tx: "confirmed",
          receipts: ["confirmed"],
        });
        // The publisher lock is never bypassed, however silent its holder.
        expect(
          await contender.runExclusive("publisher", async () => 1),
        ).toEqual({
          ran: false,
        });
        trackerHolder.cont();
        publisherHolder.cont();
        await sleep(400);
        expect(await state(hash, ids)).toEqual({
          tx: "confirmed",
          receipts: ["confirmed"],
        }); // resumption wrote nothing
        expect(await contender.runExclusive("tracker", async () => 1)).toEqual({
          ran: false,
        }); // alive again: honoured
        await contender.close();
      } finally {
        trackerHolder.kill();
        publisherHolder.kill();
      }
    },
  );

  it("a stale tracker pass that resumes after a bypassing pass cannot demote, drop or release anything", async () => {
    const { ids, rows, hash } = await seed("stale", 2);
    // A: the paused pass. Its chain answers are from before the pause.
    const stale = new FakeChain();
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    let reached!: () => void;
    const inside = new Promise<void>((done) => (reached = done));
    stale.gate = async () => {
      reached();
      await gate;
    };
    stale.set(hash, minedFor(hash, rows, { confirmations: 2 })); // fewer confirmations, same block
    const a = tracker(stale).run();
    await inside;
    // B: the bypassing pass completes while A is paused.
    const fresh = new FakeChain();
    fresh.set(hash, minedFor(hash, rows, { confirmations: 9 }));
    await tracker(fresh).run();
    expect(await state(hash, ids)).toEqual({
      tx: "confirmed",
      receipts: ["confirmed", "confirmed"],
    });
    release();
    await a;
    expect(await state(hash, ids)).toEqual({
      tx: "confirmed",
      receipts: ["confirmed", "confirmed"],
    });

    // The same with a stale "not found" (a node that never saw it).
    const second = await seed("stale2");
    const behind = new FakeChain();
    let go!: () => void;
    const hold = new Promise<void>((done) => (go = done));
    let there!: () => void;
    const wait = new Promise<void>((done) => (there = done));
    behind.gate = async () => {
      there();
      await hold;
    };
    const pass = tracker(behind).run(); // answers null for every hash
    await wait;
    const good = new FakeChain();
    good.set(
      second.hash,
      minedFor(second.hash, second.rows, { confirmations: 9 }),
    );
    await tracker(good).run();
    go();
    await pass;
    expect(await state(second.hash, second.ids)).toEqual({
      tx: "confirmed",
      receipts: ["confirmed"],
    });
  });

  it("two tracker passes at the same instant converge on the same state as one", async () => {
    const { ids, rows, hash } = await seed("race", 3);
    const chainFor = () => {
      const c = new FakeChain();
      c.set(hash, minedFor(hash, rows, { confirmations: 9 }));
      c.gate = async () => {
        await sleep(20);
      };
      return c;
    };
    await Promise.all([
      tracker(chainFor()).run(),
      tracker(chainFor()).run(),
      tracker(chainFor()).run(),
    ]);
    expect(await state(hash, ids)).toEqual({
      tx: "confirmed",
      receipts: ["confirmed", "confirmed", "confirmed"],
    });
  });

  it("lease bounds: a cycle is capped well inside the lease, the CLI refuses a longer one, and the default fits", async () => {
    expect(DEFAULT_CYCLE.maxMs).toBeLessThanOrEqual(MAX_RUN_MS);
    expect(MAX_RUN_MS).toBeLessThan(DEFAULT_LOCK_OPTIONS.maxHoldMs);
    const env = {
      DATABASE_URL_POOLED: db.url,
      RECEIPT_LOCK_DATABASE_URL: db.url,
    };
    expect(
      await main(
        ["--tracker", "--max-seconds", String(MAX_RUN_MS / 1000 + 1)],
        env,
      ),
    ).toBe(2);
  });

  it("a hung RPC ends the pass at the runner's own limit, long before any lease could expire", async () => {
    await seed("hang");
    const { runReceiptCycle } = await import("../../jobs/receipts.js");
    const chain = new FakeChain();
    chain.gate = () => new Promise<void>(() => undefined); // never answers
    const locks = ReceiptLocks.fromUrl(db.url, { ...quiet, staleAfterMs: 0 });
    const started = Date.now();
    const result = await runReceiptCycle(
      {
        locks,
        store: db.store(),
        tracker: tracker(chain),
        publisher: undefined,
        log: () => undefined,
      },
      { ...DEFAULT_CYCLE, mode: "tracker", maxMs: 300, followMs: 0 },
    );
    expect(result).toMatchObject({ timedOut: true, exitCode: 1 });
    expect(Date.now() - started).toBeLessThan(3000);
    const free = await ReceiptLocks.fromUrl(db.url, quiet).tryAcquire(
      "tracker",
    );
    expect(free).not.toBeNull();
    await free!.release();
  });

  it("if a lease does expire mid-pass the pass stops between transactions and nothing is damaged", async () => {
    const a = await seed("lease-a");
    const b = await seed("lease-b");
    const chain = new FakeChain();
    for (const x of [a, b])
      chain.set(x.hash, minedFor(x.hash, x.rows, { confirmations: 9 }));
    chain.gate = async (_h, call) => {
      if (call === 1) await sleep(500); // longer than the 150 ms lease
    };
    const locks = ReceiptLocks.fromUrl(db.url, {
      ...quiet,
      staleAfterMs: 0,
      maxHoldMs: 150,
    });
    const outcome = await locks.runExclusive("tracker", (signal) =>
      tracker(chain).run(signal),
    );
    expect(outcome.ran).toBe(true);
    const done = [
      await state(a.hash, a.ids),
      await state(b.hash, b.ids),
    ].filter((s) => s.tx === "confirmed");
    expect(done).toHaveLength(1); // the second transaction was not followed after expiry
    await tracker(chain).run(); // the next pass finishes it
    expect((await state(b.hash, b.ids)).tx).toBe("confirmed");
    expect((await state(a.hash, a.ids)).tx).toBe("confirmed");
  });

  it("a lock connection that the server ends unexpectedly cannot raise an unhandled error", async () => {
    const locks = ReceiptLocks.fromUrl(db.url, quiet);
    const client = await (
      locks as unknown as { connect(): Promise<pg.Client> }
    ).connect();
    expect(client.listenerCount("error")).toBeGreaterThan(0); // the guard itself
    const unhandled: unknown[] = [];
    const record = (e: unknown) => void unhandled.push(e);
    process.on("uncaughtException", record);
    try {
      await pool.query("SELECT pg_terminate_backend($1)", [
        (client as unknown as { processID: number }).processID,
      ]);
      await sleep(300); // the 'error' event fires here
      expect(unhandled).toEqual([]);
    } finally {
      process.off("uncaughtException", record);
      await client.end().catch(() => undefined);
    }
    // Still true once released, and while acquiring against a terminated session.
    const lease = (await locks.tryAcquire("tracker"))!;
    await pool.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = $1 AND datname = current_database()",
      [LOCK_APPLICATION_NAME],
    );
    await sleep(300);
    expect(lease.lost).toBe(true);
    await lease.release();
  });
});
