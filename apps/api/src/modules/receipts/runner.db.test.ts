/**
 * The one-pass runner with the real publisher, tracker, store and locks on a
 * local PostgreSQL, a scripted chain and a fake signer (no network, no keys).
 * Skipped unless RECEIPTS_TEST_ADMIN_URL points at a loopback PostgreSQL.
 */
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  main,
  runReceiptCycle,
  DEFAULT_CYCLE,
  type CycleOptions,
} from "../../jobs/receipts.js";
import { exclusivePass, LOCK_CLASS_ID, ReceiptLocks } from "./coordination.js";
import { DEFAULT_PUBLISHER_OPTIONS, ReceiptPublisher } from "./publisher.js";
import { ReceiptPublishing } from "./publishing.js";
import { DEFAULT_TRACKER_OPTIONS, ReceiptTracker } from "./tracker.js";
import {
  adminUrl,
  CONTRACT,
  createTestDatabase,
  FakeChain,
  FakeSigner,
  hashOf,
  minedFor,
  queueReceipt,
  SENDER,
  snapshot,
  type TestDatabase,
} from "./receiptTestKit.js";
import type { ReceiptStore } from "./store.js";

const OPTIONS = {
  ...DEFAULT_PUBLISHER_OPTIONS,
  mineTimeoutMs: 60,
  pollMs: 5,
  log: () => undefined,
};
const FAST_LOCKS = {
  heartbeatMs: 50,
  staleAfterMs: 0,
  maxHoldMs: 600_000,
  log: () => undefined,
};
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe.skipIf(!adminUrl)(
  "one-pass receipt runner on a local database",
  () => {
    let db: TestDatabase;
    let pool: pg.Pool;
    let store: ReceiptStore;
    let chain: FakeChain;
    const lines: string[] = [];

    /** One "process": its own store, locks, publisher and tracker. */
    function node(
      parts: {
        signer?: FakeSigner | null;
        chain?: FakeChain;
        now?: () => Date;
      } = {},
    ) {
      const s = db.store();
      const c = parts.chain ?? chain;
      const now = parts.now ?? (() => new Date());
      const sg =
        parts.signer === null ? undefined : (parts.signer ?? new FakeSigner());
      const publishing = new ReceiptPublishing({
        store: s,
        chain: c,
        pinnedAddress: CONTRACT,
        publisherAddress: SENDER,
        minConfirmations: 5,
        now,
      });
      return {
        store: s,
        signer: sg,
        locks: ReceiptLocks.fromUrl(db.url, FAST_LOCKS),
        publisher: sg
          ? new ReceiptPublisher(s, c, publishing, sg, OPTIONS, now)
          : undefined,
        tracker: new ReceiptTracker(
          s,
          c,
          { ...DEFAULT_TRACKER_OPTIONS, minConfirmations: 5 },
          now,
        ),
      };
    }
    const run = (
      n: ReturnType<typeof node>,
      options: Partial<CycleOptions> = {},
      extra: object = {},
    ) =>
      runReceiptCycle(
        {
          locks: n.locks,
          store: n.store,
          publisher: n.publisher,
          tracker: n.tracker,
          log: (l) => void lines.push(l),
          ...extra,
        },
        { ...DEFAULT_CYCLE, followMs: 0, ...options },
      );
    const mineOnBroadcast = (n: ReturnType<typeof node>, confirmations = 6) => {
      n.signer!.afterBroadcast = async (hash) => {
        const open = (await n.store.outboxOpen(SENDER))!;
        chain.set(
          hash,
          minedFor(hash, await n.store.getMany(open.receiptIds), {
            confirmations,
          }),
        );
      };
    };
    const outbox = async () =>
      (
        await pool.query(
          "SELECT status FROM receipt_publisher_outbox ORDER BY created_at",
        )
      ).rows.map((r) => r.status as string);
    const heldLocks = async () =>
      (
        await pool.query(
          `SELECT count(*)::int AS n FROM pg_locks WHERE locktype='advisory' AND granted AND classid = ${LOCK_CLASS_ID} AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
        )
      ).rows[0].n as number;
    /** A published, still-confirming transaction for the tracker to follow. */
    const seedConfirming = async (tag: string) => {
      const id = await queueReceipt(pool);
      const rows = await store.getMany([id]);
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
      return { id, rows, hash: hashOf(tag) };
    };
    const statusOf = async (ids: string[]) =>
      (await store.getMany(ids)).map((r) => r.status);

    beforeAll(async () => {
      db = await createTestDatabase();
      pool = db.pool();
      store = db.store();
    });
    afterAll(async () => db?.drop());
    beforeEach(async () => {
      chain = new FakeChain();
      lines.length = 0;
      await pool.query(
        "TRUNCATE purchase_receipts, receipt_transactions, receipt_publisher_outbox, cottage_decoration_purchases CASCADE",
      );
    });

    it("publishes and confirms in one cycle, then leaves no lock behind", async () => {
      const ids = [await queueReceipt(pool), await queueReceipt(pool)];
      const n = node();
      mineOnBroadcast(n);
      const result = await run(n);
      expect(result).toMatchObject({
        exitCode: 0,
        publisher: "ran",
        tracker: "ran",
        timedOut: false,
      });
      expect(await statusOf(ids)).toEqual(["confirmed", "confirmed"]);
      expect(n.signer!.broadcasts).toHaveLength(1);
      expect(await heldLocks()).toBe(0);
    });

    it("keeps tracking for a bounded time while receipts it published are confirming", async () => {
      const ids = [await queueReceipt(pool)];
      const n = node();
      mineOnBroadcast(n, 2); // not deep enough yet
      let slept = 0;
      const result = await run(
        n,
        { followMs: 60_000, followIntervalMs: 1000, maxMs: 120_000 },
        {
          sleep: async () => {
            slept += 1;
            const hash = (await n.store.getMany(ids))[0]!.transactionHash!;
            chain.set(
              hash,
              minedFor(hash, await n.store.getMany(ids), { confirmations: 8 }),
            );
          },
        },
      );
      expect(slept).toBe(1);
      expect(result.trackerPasses).toBe(2);
      expect(await statusOf(ids)).toEqual(["confirmed"]);
    });

    it("two runners starting together: one publishes, the other skips, nothing is sent twice", async () => {
      const ids = [await queueReceipt(pool), await queueReceipt(pool)];
      const a = node();
      const b = node();
      let entered = 0;
      let open!: () => void;
      const both = new Promise<void>((done) => (open = done));
      for (const n of [a, b]) {
        mineOnBroadcast(n);
        n.signer!.onPrepare = async () => {
          entered += 1;
          if (entered === 1) await sleep(150); // hold the lock so the other one sees it busy
          open();
          await both;
        };
      }
      const [ra, rb] = await Promise.all([run(a), run(b)]);
      expect([ra.publisher, rb.publisher].sort()).toEqual(["busy", "ran"]);
      expect(ra.exitCode + rb.exitCode).toBe(0);
      expect(a.signer!.broadcasts.length + b.signer!.broadcasts.length).toBe(1);
      expect(await outbox()).toEqual(["recorded"]);
      expect(await statusOf(ids)).toEqual(["confirmed", "confirmed"]);
    });

    it("the API's publisher pass and the runner overlap: the runner skips publishing but still tracks", async () => {
      const ids = [await queueReceipt(pool)];
      const api = node();
      mineOnBroadcast(api);
      let inside!: () => void;
      const apiInside = new Promise<void>((done) => (inside = done));
      let letGo!: () => void;
      const gate = new Promise<void>((done) => (letGo = done));
      api.signer!.onPrepare = async () => {
        inside();
        await gate;
      };
      const apiPass = exclusivePass(api.locks, "publisher", () =>
        api.publisher!.run(),
      );
      await apiInside;
      const other = await seedConfirming("overlap");
      chain.set(
        other.hash,
        minedFor(other.hash, other.rows, { confirmations: 9 }),
      );
      const runner = node();
      const result = await run(runner);
      expect(await statusOf([other.id])).toEqual(["confirmed"]);
      expect(result).toMatchObject({
        publisher: "busy",
        tracker: "ran",
        exitCode: 0,
      });
      expect(runner.signer!.prepared).toHaveLength(0);
      letGo();
      expect(await apiPass).toBe(true);
      expect(await statusOf(ids)).toEqual(["confirmed"]);
      expect(await outbox()).toEqual(["recorded"]);
    });

    it("the API's tracker pass and the runner overlap: the runner's tracker skips, the API's finishes", async () => {
      const ids = [await queueReceipt(pool)];
      const seed = node();
      const rows = await seed.store.getMany(ids);
      await seed.store.publish({
        transactionHash: hashOf("t"),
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
      chain.set(hashOf("t"), minedFor(hashOf("t"), rows, { confirmations: 9 }));
      let inside!: () => void;
      const apiInside = new Promise<void>((done) => (inside = done));
      let letGo!: () => void;
      const gate = new Promise<void>((done) => (letGo = done));
      const slow = new FakeChain();
      slow.set(hashOf("t"), minedFor(hashOf("t"), rows, { confirmations: 9 }));
      slow.gate = async () => {
        inside();
        await gate;
      };
      const api = node({ chain: slow });
      const apiPass = exclusivePass(api.locks, "tracker", (signal) =>
        api.tracker.run(signal),
      );
      await apiInside;
      const result = await run(node({ signer: null }), { mode: "tracker" });
      expect(result.tracker).toBe("busy");
      expect(result.exitCode).toBe(0);
      letGo();
      await apiPass;
      expect(await statusOf(ids)).toEqual(["confirmed"]);
    });

    it("repeated cycles converge: one transaction, no change after the first", async () => {
      const ids = [await queueReceipt(pool)];
      const first = node();
      mineOnBroadcast(first);
      await run(first);
      const after = await snapshot(pool);
      for (let i = 0; i < 4; i += 1) {
        const again = node();
        mineOnBroadcast(again);
        expect((await run(again)).exitCode).toBe(0);
      }
      expect(await snapshot(pool)).toEqual(after);
      expect(await outbox()).toEqual(["recorded"]);
      expect(await statusOf(ids)).toEqual(["confirmed"]);
    });

    it("recovers after a long sleep: stranded receipts publish, and a transaction left open is attached, not dropped", async () => {
      const ids = [await queueReceipt(pool), await queueReceipt(pool)];
      const before = node();
      await run(before); // broadcast, never mined: the API "went to sleep" here
      expect(await outbox()).toEqual(["broadcast"]);
      const hash = (
        await pool.query(
          "SELECT transaction_hash h FROM receipt_publisher_outbox",
        )
      ).rows[0].h as string;
      chain.set(
        hash,
        minedFor(hash, await store.getMany(ids), { confirmations: 900 }),
      );
      const later = () => new Date(Date.now() + 6 * 3_600_000);
      const woke = node({ now: later });
      woke.signer!.minedNonceValue = 8;
      expect((await run(woke)).exitCode).toBe(0);
      expect(await outbox()).toEqual(["recorded"]);
      expect(woke.signer!.prepared).toHaveLength(0);
      expect(await statusOf(ids)).toEqual(["confirmed", "confirmed"]);
    });

    it("recovers a tracked transaction after a long sleep without dropping it on one stale answer", async () => {
      const ids = [await queueReceipt(pool)];
      const seed = node();
      const rows = await seed.store.getMany(ids);
      await seed.store.publish({
        transactionHash: hashOf("old"),
        contractAddress: CONTRACT,
        sender: SENDER,
        events: rows.map((r, i) => ({ id: r.id, logIndex: i })),
        status: "confirming",
        blockNumber: 500,
        blockHash: hashOf("block-500"),
        gasUsed: 1n,
        effectiveGasPrice: 1n,
        now: new Date(Date.now() - 6 * 3_600_000),
      });
      chain.enqueue(hashOf("old"), null); // a node that is behind answers once
      chain.set(
        hashOf("old"),
        minedFor(hashOf("old"), rows, { confirmations: 9 }),
      );
      await run(node({ signer: null }), { mode: "tracker" });
      expect(await statusOf(ids)).toEqual(["confirming"]);
      expect((await store.getTransaction(hashOf("old")))!.status).toBe(
        "confirming",
      );
      await run(node({ signer: null }), { mode: "tracker" });
      expect(await statusOf(ids)).toEqual(["confirmed"]);
    });

    it("a stuck cycle times out, exits non-zero, frees its locks, and the next cycle finishes the job", async () => {
      const ids = [await queueReceipt(pool)];
      const n = node();
      let letGo!: () => void;
      const hang = new Promise<void>((done) => (letGo = done));
      n.signer!.onPrepare = () => hang;
      const result = await run(n, { maxMs: 150 });
      expect(result.timedOut).toBe(true);
      expect(result.exitCode).toBe(1);
      expect(await heldLocks()).toBe(0);
      letGo();
      // In a real run the process exits here; in a test the abandoned pass keeps
      // going, so wait until it has finished before the next cycle starts.
      for (let i = 0; i < 100 && (await outbox())[0] !== "broadcast"; i += 1)
        await sleep(20);
      await sleep(150);
      const next = node();
      mineOnBroadcast(next);
      const again = await run(next);
      expect(again.exitCode).toBe(0);
      expect(new Set(await outbox()).size).toBeLessThanOrEqual(2);
      expect(await statusOf(ids)).toEqual(["confirmed"]);
      expect((await store.counts()).queued ?? 0).toBe(0);
    });

    it("a failing publisher exits non-zero; fee and hourly-limit waits do not", async () => {
      await queueReceipt(pool);
      chain.amoy = false;
      const bad = await run(node());
      expect(bad.publisher).toBe("error");
      expect(bad.exitCode).toBe(1);
      chain.amoy = true;
      const dear = node();
      dear.signer!.fee = 500n * 10n ** 9n;
      const wait = await run(dear);
      expect(wait.publisher).toBe("deferred");
      expect(wait.exitCode).toBe(0);
    });

    it("exits non-zero when asked to publish without a publisher, or to track without a chain", async () => {
      const noKey = await run(node({ signer: null }), { mode: "publisher" });
      expect(noKey.exitCode).toBe(1);
      const tracking = await run(node({ signer: null }));
      expect(tracking.publisher).toBe("absent");
      expect(tracking.exitCode).toBe(0); // default mode: tracking only is fine
      const n = node();
      const result = await runReceiptCycle(
        {
          locks: n.locks,
          store: n.store,
          publisher: undefined,
          tracker: undefined,
          log: () => undefined,
        },
        { ...DEFAULT_CYCLE, mode: "tracker" },
      );
      expect(result.exitCode).toBe(1);
    });

    it("an unreachable lock database is a failure, not a silent success", async () => {
      const n = node();
      const dead = ReceiptLocks.fromUrl(
        "postgres://u:p@127.0.0.1:1/none",
        FAST_LOCKS,
      );
      const result = await runReceiptCycle(
        {
          locks: dead,
          store: n.store,
          publisher: n.publisher,
          tracker: n.tracker,
          log: () => undefined,
        },
        { ...DEFAULT_CYCLE, followMs: 0 },
      );
      expect(result.exitCode).toBe(1);
      expect(n.signer!.prepared).toHaveLength(0);
    });

    it("a lost lock connection stops the tracker between transactions", async () => {
      const ids = [await queueReceipt(pool), await queueReceipt(pool)];
      const seed = node();
      for (const [i, id] of ids.entries()) {
        const rows = await seed.store.getMany([id]);
        await seed.store.publish({
          transactionHash: hashOf(`tx${i}`),
          contractAddress: CONTRACT,
          sender: SENDER,
          events: [{ id, logIndex: 0 }],
          status: "confirming",
          blockNumber: 500,
          blockHash: hashOf("block-500"),
          gasUsed: 1n,
          effectiveGasPrice: 1n,
          now: new Date(Date.now() - 1000 * (2 - i)),
        });
        chain.set(
          hashOf(`tx${i}`),
          minedFor(hashOf(`tx${i}`), rows, { confirmations: 9 }),
        );
      }
      const n = node({ signer: null });
      let calls = 0;
      chain.gate = async () => {
        calls += 1;
        if (calls === 1) {
          await pool.query(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'frostbound-receipt-lock' AND datname = current_database()",
          );
          await sleep(150); // the heartbeat notices
        }
      };
      await run(n, { mode: "tracker" });
      expect(calls).toBe(1); // the second transaction was not followed
      expect(
        (await statusOf(ids)).filter((s) => s === "confirmed"),
      ).toHaveLength(1);
      chain.gate = undefined;
      await run(node({ signer: null }), { mode: "tracker" });
      expect(await statusOf(ids)).toEqual(["confirmed", "confirmed"]);
    });

    describe("tracker-only mode", () => {
      it("never calls the publisher, even if one is supplied", async () => {
        const seeded = await seedConfirming("no-publisher");
        chain.set(
          seeded.hash,
          minedFor(seeded.hash, seeded.rows, { confirmations: 9 }),
        );
        const n = node();
        let called = 0;
        const result = await runReceiptCycle(
          {
            locks: n.locks,
            store: n.store,
            tracker: n.tracker,
            publisher: {
              run: async () => void (called += 1),
              status: () => ({ lastError: null }),
            } as never,
            log: () => undefined,
          },
          { ...DEFAULT_CYCLE, mode: "tracker", followMs: 0 },
        );
        expect(called).toBe(0);
        expect(result).toMatchObject({
          publisher: "skipped",
          tracker: "ran",
          exitCode: 0,
        });
        expect(n.signer!.prepared).toHaveLength(0);
      });

      it("with nothing to track it is a clean no-op that never calls the chain and holds no lock afterwards", async () => {
        chain.amoy = false; // any RPC call would now fail the run
        const result = await run(node({ signer: null }), { mode: "tracker" });
        expect(result).toMatchObject({
          exitCode: 0,
          tracker: "idle",
          trackerPasses: 0,
        });
        expect(await heldLocks()).toBe(0);
      });
    });

    describe("command line", () => {
      const local = {
        DATABASE_URL_POOLED: "postgres://postgres:x@127.0.0.1:1/none",
      };
      const trackerEnv = () => ({
        ...local,
        DATABASE_URL_POOLED: db.url,
        PURCHASE_RECEIPTS_ENABLED: "true",
        POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "http://127.0.0.1:1",
        RECEIPT_LOCK_DATABASE_URL: db.url,
      });
      const quietly = async <T>(work: () => Promise<T>) => {
        const seen: string[] = [];
        const log = console.log;
        const error = console.error;
        console.log = (...a: unknown[]) => void seen.push(a.join(" "));
        console.error = (...a: unknown[]) => void seen.push(a.join(" "));
        try {
          return { value: await work(), seen };
        } finally {
          console.log = log;
          console.error = error;
        }
      };

      it("--tracker runs with no pseudonym secret and no publisher settings, and a busy lock is a safe no-op (exit 0)", async () => {
        const other = ReceiptLocks.fromUrl(db.url, FAST_LOCKS);
        const holding = (await other.tryAcquire("tracker"))!;
        const { value, seen } = await quietly(() =>
          main(["--tracker"], trackerEnv()),
        );
        await holding.release();
        expect(value).toBe(0);
        expect(seen.join("\n")).toMatch(
          /tracker: another process holds the lock/,
        );
      });

      it("--tracker fails visibly (exit 1) when the chain cannot be reached", async () => {
        await seedConfirming("cli-rpc");
        const { value, seen } = await quietly(() =>
          main(["--tracker", "--max-seconds", "20"], trackerEnv()),
        );
        expect(value).toBe(1);
        expect(seen.join("\n")).not.toMatch(/127\.0\.0\.1:1|postgres:/); // no addresses or URLs logged
        expect(await heldLocks()).toBe(0);
      });

      it("--tracker fails visibly (exit 1) when the lock database is unreachable", async () => {
        const { value } = await quietly(() =>
          main(["--tracker"], {
            ...trackerEnv(),
            RECEIPT_LOCK_DATABASE_URL: "postgres://u:p@127.0.0.1:1/none",
          }),
        );
        expect(value).toBe(1);
      });

      it("--tracker with missing configuration exits 2 and never starts", async () => {
        for (const drop of [
          "PURCHASE_RECEIPTS_ENABLED",
          "POLYGON_AMOY_RPC_PRIMARY_SECRET_REF",
          "RECEIPT_LOCK_DATABASE_URL",
        ]) {
          const env = { ...trackerEnv() } as Record<string, string | undefined>;
          delete env[drop];
          const { value } = await quietly(() => main(["--tracker"], env));
          expect(value, drop).toBe(2);
        }
      });

      it("refuses to run without the lock URL, with a pooled one, with unknown arguments or with receipts off", async () => {
        expect(await main([], { ...local })).toBe(2);
        expect(
          await main(["--wat"], {
            ...local,
            RECEIPT_LOCK_DATABASE_URL: db.url,
          }),
        ).toBe(2);
        expect(
          await main(["--max-seconds", "0"], {
            ...local,
            RECEIPT_LOCK_DATABASE_URL: db.url,
          }),
        ).toBe(2);
        expect(
          await main([], { ...local, RECEIPT_LOCK_DATABASE_URL: db.url }),
        ).toBe(2); // PURCHASE_RECEIPTS_ENABLED not set
        expect(
          await main([], {
            ...local,
            PURCHASE_RECEIPTS_ENABLED: "true",
            RECEIPT_LOCK_DATABASE_URL:
              "postgres://u:p@ep-a-pooler.x.aws.neon.tech/d",
          }),
        ).toBe(2);
      });
    });
  },
);
