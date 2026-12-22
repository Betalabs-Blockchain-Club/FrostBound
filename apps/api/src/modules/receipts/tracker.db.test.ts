/**
 * ReceiptTracker against a real (local) database and a scripted chain: state
 * transitions, idempotence, no regression from stale or inconsistent RPC
 * answers, and safety when several trackers run at once. Skipped unless
 * RECEIPTS_TEST_ADMIN_URL points at a loopback PostgreSQL.
 */
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  adminUrl,
  CONTRACT,
  createTestDatabase,
  FakeChain,
  hashOf,
  minedFor,
  queueReceipt,
  SENDER,
  snapshot,
  type TestDatabase,
} from "./receiptTestKit.js";
import { DEFAULT_TRACKER_OPTIONS, ReceiptTracker } from "./tracker.js";
import type { ReceiptStore } from "./store.js";

const T0 = new Date("2026-12-02T00:00:00Z");
const at = (ms: number) => new Date(T0.getTime() + ms);
const MIN = 60_000;
const TX = hashOf("tx-1");

describe.skipIf(!adminUrl)("ReceiptTracker on a local database", () => {
  let db: TestDatabase;
  let pool: pg.Pool;
  let store: ReceiptStore;
  let chain: FakeChain;

  const tracker = (
    clock: Date | (() => Date) = T0,
    useStore = store,
    useChain: FakeChain = chain,
  ) =>
    new ReceiptTracker(
      useStore,
      useChain,
      { ...DEFAULT_TRACKER_OPTIONS, minConfirmations: 5 },
      typeof clock === "function" ? clock : () => clock,
    );

  /** Publishes `ids` as `hash`, the way an accepted transaction is recorded. */
  async function attach(
    ids: string[],
    hash = TX,
    status: "confirming" | "confirmed" = "confirming",
    block = 500,
    when = T0,
  ) {
    const rows = await store.getMany(ids);
    await store.publish({
      transactionHash: hash,
      contractAddress: CONTRACT,
      sender: SENDER,
      events: rows.map((row, index) => ({ id: row.id, logIndex: index })),
      status,
      blockNumber: block,
      blockHash: hashOf(`block-${block}`),
      gasUsed: 1n,
      effectiveGasPrice: 1n,
      now: when,
    });
  }
  const rowsOf = async (ids: string[]) => store.getMany(ids);
  const txOf = async (hash = TX) => (await store.getTransaction(hash))!;
  const mined = async (
    ids: string[],
    confirmations: number,
    hash = TX,
    block = 500,
  ) => minedFor(hash, await rowsOf(ids), { confirmations, blockNumber: block });

  beforeAll(async () => {
    db = await createTestDatabase();
    pool = db.pool();
    store = db.store();
  });
  afterAll(async () => db?.drop());
  beforeEach(async () => {
    chain = new FakeChain();
    await pool.query(
      "TRUNCATE purchase_receipts, receipt_transactions, receipt_publisher_outbox, cottage_decoration_purchases CASCADE",
    );
  });

  describe("normal transitions", () => {
    it("stays confirming below the required depth and confirms at it", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      chain.set(TX, await mined([id], 4));
      await tracker(at(MIN)).run();
      expect((await txOf()).status).toBe("confirming");
      expect((await rowsOf([id]))[0]!.status).toBe("confirming");

      chain.set(TX, await mined([id], 5));
      await tracker(at(2 * MIN)).run();
      const tx = await txOf();
      expect(tx.status).toBe("confirmed");
      expect(tx.confirmedAt).not.toBeNull();
      const row = (await rowsOf([id]))[0]!;
      expect(row.status).toBe("confirmed");
      expect(row.transactionHash).toBe(TX);
      expect(row.confirmedAt).not.toBeNull();
    });

    it("is idempotent: the same answer applied three times changes nothing after the first", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      chain.set(TX, await mined([id], 6));
      await tracker(at(MIN)).run();
      const once = await snapshot(pool);
      await tracker(at(2 * MIN)).run();
      await tracker(at(3 * MIN)).run();
      expect(await snapshot(pool)).toEqual(once);
    });

    it("never changes a receipt's transaction hash or log index while tracking", async () => {
      const ids = [await queueReceipt(pool), await queueReceipt(pool)];
      await attach(ids);
      const before = (await rowsOf(ids)).map((r) => [
        r.id,
        r.transactionHash,
        r.logIndex,
      ]);
      for (const confirmations of [1, 3, 5, 9, 2, 12]) {
        chain.set(TX, await mined(ids, confirmations));
        await tracker(at(confirmations * MIN)).run();
        expect(
          (await rowsOf(ids)).map((r) => [r.id, r.transactionHash, r.logIndex]),
        ).toEqual(before);
      }
    });

    it("sends receipts back to pending when the transaction reverted", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      chain.set(TX, minedFor(TX, await rowsOf([id]), { success: false }));
      await tracker(at(MIN)).run();
      expect((await txOf()).status).toBe("failed");
      const row = (await rowsOf([id]))[0]!;
      expect(row.status).toBe("queued");
      expect(row.transactionHash).toBeNull();
    });

    it("releases receipts whose events are not what the transaction recorded", async () => {
      const [a, b] = [await queueReceipt(pool), await queueReceipt(pool)];
      await attach([a, b]);
      chain.set(TX, minedFor(TX, await rowsOf([a]), {})); // second event missing
      await tracker(at(MIN)).run();
      expect((await txOf()).status).toBe("failed");
      expect((await rowsOf([a, b])).every((r) => r.status === "queued")).toBe(
        true,
      );
    });

    it("releases a transaction that was sent to some other contract", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      chain.set(
        TX,
        minedFor(TX, await rowsOf([id]), { to: `0x${"99".repeat(20)}` }),
      );
      await tracker(at(MIN)).run();
      expect((await txOf()).status).toBe("failed");
    });
  });

  describe("RPC failures change nothing", () => {
    it("an error for one transaction is noted (without the RPC address) and the rest continue", async () => {
      const [a, b] = [await queueReceipt(pool), await queueReceipt(pool)];
      await attach([a], hashOf("tx-a"));
      await attach([b], hashOf("tx-b"));
      chain.set(
        hashOf("tx-a"),
        new Error(
          "fetch failed for https://rpc.example/v2/SECRETKEYSECRETKEYSECRETKEY123456789",
        ),
      );
      chain.set(
        hashOf("tx-b"),
        minedFor(hashOf("tx-b"), await rowsOf([b]), { confirmations: 9 }),
      );
      await tracker(at(MIN)).run();
      const failed = await txOf(hashOf("tx-a"));
      expect(failed.status).toBe("confirming");
      expect(failed.lastError).toMatch(/\[rpc\]/);
      expect(failed.lastError).not.toMatch(/SECRETKEY|rpc\.example/);
      expect((await txOf(hashOf("tx-b"))).status).toBe("confirmed");
    });

    it("an unreachable network rejects the pass and leaves every row as it was", async () => {
      const id = await queueReceipt(pool);
      await attach([id], TX, "confirmed");
      const before = await snapshot(pool);
      chain.amoy = false;
      await expect(tracker(at(5 * MIN)).run()).rejects.toThrow();
      expect(await snapshot(pool)).toEqual(before);
    });

    it("a timeout answer followed by a good one recovers", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      chain.enqueue(TX, new Error("The request timed out."));
      chain.set(TX, await mined([id], 7));
      await tracker(at(MIN)).run();
      expect((await txOf()).status).toBe("confirming");
      await tracker(at(2 * MIN)).run();
      expect((await txOf()).status).toBe("confirmed");
      expect((await txOf()).lastError).toBeNull();
    });
  });

  describe("a transaction the chain does not show (two-observation rule)", () => {
    const GAP = DEFAULT_TRACKER_OPTIONS.missingAfterMs;

    it("one miss after hours of silence never drops a mined transaction", async () => {
      const id = await queueReceipt(pool);
      await attach([id]); // last seen at T0
      chain.set(TX, null); // a lagging node
      await tracker(at(6 * 60 * MIN)).run(); // six hours later (the API slept)
      expect((await txOf()).status).toBe("confirming");
      expect((await rowsOf([id]))[0]!.status).toBe("confirming");
      expect((await rowsOf([id]))[0]!.transactionHash).toBe(TX);
    });

    it("two misses seconds apart are one observation, not two", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      chain.set(TX, null);
      await tracker(at(6 * 60 * MIN)).run();
      await tracker(at(6 * 60 * MIN + 10_000)).run();
      await tracker(at(6 * 60 * MIN + 20_000)).run();
      expect((await txOf()).status).toBe("confirming");
    });

    it("sustained misses over time, after the waiting period, release the receipts", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      chain.set(TX, null);
      await tracker(at(GAP + MIN)).run(); // first miss
      expect((await txOf()).status).toBe("confirming");
      await tracker(at(GAP + 10 * MIN)).run(); // still missing 9 minutes later
      expect((await txOf()).status).toBe("dropped");
      const row = (await rowsOf([id]))[0]!;
      expect(row.status).toBe("queued");
      expect(row.transactionHash).toBeNull();
    });

    it("a sighting between two misses starts the count again", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      chain.set(TX, null);
      await tracker(at(GAP + MIN)).run(); // miss 1
      chain.set(TX, await mined([id], 2));
      await tracker(at(GAP + 4 * MIN)).run(); // seen
      expect((await txOf()).lastError).toBeNull();
      chain.set(TX, null);
      await tracker(at(GAP + 20 * MIN)).run(); // a new first miss, not a second
      expect((await txOf()).status).toBe("confirming");
    });

    it("does not drop before the waiting period even if misses are far apart", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      chain.set(TX, null);
      await tracker(at(2 * MIN)).run();
      await tracker(at(20 * MIN)).run();
      expect((await txOf()).status).toBe("confirming");
    });

    it("a confirmed transaction is not un-confirmed by one miss", async () => {
      const id = await queueReceipt(pool);
      await attach([id], TX, "confirmed");
      chain.set(TX, null);
      await tracker(at(MIN)).run();
      expect((await txOf()).status).toBe("confirmed");
      expect((await rowsOf([id]))[0]!.status).toBe("confirmed");
    });

    it("a confirmed transaction that stays missing is un-confirmed, never dropped, until the waiting period passes", async () => {
      const id = await queueReceipt(pool);
      await attach([id], TX, "confirmed");
      chain.set(TX, null);
      await tracker(at(MIN)).run();
      await tracker(at(MIN + 6 * MIN)).run();
      const tx = await txOf();
      expect(tx.status).toBe("confirming");
      expect(tx.blockNumber).toBeNull();
      expect((await rowsOf([id]))[0]!.status).toBe("confirming");
      expect((await rowsOf([id]))[0]!.transactionHash).toBe(TX);
    });
  });

  describe("no regression from stale or inconsistent answers", () => {
    it("a node that is behind (fewer confirmations, same block) cannot demote a confirmed transaction", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      chain.set(TX, await mined([id], 8));
      await tracker(at(MIN)).run();
      expect((await txOf()).status).toBe("confirmed");
      chain.set(TX, await mined([id], 2)); // lagging head from a fallback node
      await tracker(at(2 * MIN)).run();
      expect((await txOf()).status).toBe("confirmed");
      expect((await txOf()).confirmedAt).not.toBeNull();
      const row = (await rowsOf([id]))[0]!;
      expect(row.status).toBe("confirmed");
      expect(row.confirmedAt).not.toBeNull();
    });

    it("a genuine reorganisation (a different block) is followed", async () => {
      const id = await queueReceipt(pool);
      await attach([id], TX, "confirmed", 500);
      chain.set(
        TX,
        minedFor(TX, await rowsOf([id]), {
          blockNumber: 503,
          blockHash: hashOf("other-block"),
          confirmations: 2,
        }),
      );
      await tracker(at(MIN)).run();
      const tx = await txOf();
      expect(tx.status).toBe("confirming");
      expect(tx.blockNumber).toBe(503);
      expect(tx.blockHash).toBe(hashOf("other-block"));
      expect((await rowsOf([id]))[0]!.blockHash).toBe(hashOf("other-block"));
    });

    it("a released transaction cannot be revived by a slow, stale pass", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      const stale = await txOf(); // what a slow tracker read before the release
      chain.set(TX, minedFor(TX, await rowsOf([id]), { success: false }));
      await tracker(at(MIN)).run();
      expect((await txOf()).status).toBe("failed");
      chain.set(TX, await mined([id], 9));
      await tracker(at(2 * MIN)).follow(stale);
      expect((await txOf()).status).toBe("failed");
      expect((await rowsOf([id]))[0]!.status).toBe("queued");
      expect((await rowsOf([id]))[0]!.transactionHash).toBeNull();
    });

    it("a replaced transaction: the old hash cannot touch the receipts of the new one", async () => {
      const id = await queueReceipt(pool);
      const OLD = hashOf("old");
      const NEW = hashOf("new");
      await attach([id], OLD);
      const stale = await txOf(OLD);
      chain.set(OLD, null);
      await tracker(at(40 * MIN)).run(); // first miss
      await tracker(at(50 * MIN)).run(); // dropped
      expect((await txOf(OLD)).status).toBe("dropped");
      await attach([id], NEW, "confirming", 520, at(51 * MIN));
      chain.set(NEW, await mined([id], 9, NEW, 520));
      await tracker(at(52 * MIN)).run();
      expect((await rowsOf([id]))[0]!.transactionHash).toBe(NEW);
      // The old hash shows up again (a slow node), seen by a stale pass.
      chain.set(OLD, await mined([id], 9, OLD, 510));
      await tracker(at(53 * MIN)).follow(stale);
      const row = (await rowsOf([id]))[0]!;
      expect(row.transactionHash).toBe(NEW);
      expect(row.status).toBe("confirmed");
      expect((await txOf(OLD)).status).toBe("dropped");
    });
  });

  describe("several trackers at once (separate pools, as separate processes)", () => {
    it("a slow pass that read an early answer cannot overwrite a newer, deeper one", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      const storeB = db.store();
      const chainA = new FakeChain();
      const chainB = new FakeChain();
      chainA.set(TX, await mined([id], 3)); // A read earlier, with 3 confirmations
      chainB.set(TX, await mined([id], 8));
      let release!: () => void;
      const hold = new Promise<void>((done) => (release = done));
      chainA.gate = () => hold; // A is paused inside its RPC call
      const a = tracker(at(10_000), store, chainA).run();
      await new Promise((r) => setTimeout(r, 50));
      await tracker(at(20_000), storeB, chainB).run(); // B finishes first
      expect((await txOf()).status).toBe("confirmed");
      release();
      await a;
      expect((await txOf()).status).toBe("confirmed");
      expect((await rowsOf([id]))[0]!.status).toBe("confirmed");
      expect((await rowsOf([id]))[0]!.confirmedAt).not.toBeNull();
    });

    it("a pass that saw nothing cannot release what another pass just confirmed", async () => {
      const id = await queueReceipt(pool);
      await attach([id]);
      const storeB = db.store();
      const chainA = new FakeChain();
      const chainB = new FakeChain();
      chainA.set(TX, null);
      chainB.set(TX, await mined([id], 8));
      let release!: () => void;
      const hold = new Promise<void>((done) => (release = done));
      chainA.gate = () => hold;
      const A = tracker(at(40 * MIN), store, chainA); // would be the "first miss"
      const a = A.run();
      await new Promise((r) => setTimeout(r, 50));
      await tracker(at(41 * MIN), storeB, chainB).run();
      release();
      await a;
      const tx = await txOf();
      expect(tx.status).toBe("confirmed");
      expect(tx.lastError).toBeNull();
      expect((await rowsOf([id]))[0]!.status).toBe("confirmed");
    });

    it("four overlapping runs reach the same state as one, and none fails", async () => {
      const ids = [
        await queueReceipt(pool),
        await queueReceipt(pool),
        await queueReceipt(pool),
      ];
      await attach(ids);
      await attach([await queueReceipt(pool)], hashOf("tx-2"));
      chain.set(TX, await mined(ids, 9));
      const second = (await rowsOf([])).length;
      void second;
      const stores = [db.store(), db.store(), db.store(), db.store()];
      const results = await Promise.allSettled(
        stores.map((s, i) => tracker(at((i + 1) * 1000), s, chain).run()),
      );
      expect(results.every((r) => r.status === "fulfilled")).toBe(true);
      const concurrent = await snapshot(pool);
      expect((await txOf()).status).toBe("confirmed");
      // One more serial run changes nothing.
      await tracker(at(MIN)).run();
      expect(await snapshot(pool)).toEqual(concurrent);
    });
  });
});
