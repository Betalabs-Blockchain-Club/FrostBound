/**
 * ReceiptPublisher and the database outbox against a real (local) database,
 * a scripted chain and a fake signer that can never send anything. These tests
 * pin the CURRENT behaviour (the publisher itself is unchanged): idempotent
 * submission, recovery after a stop at every step, overlapping runs, RPC
 * failures, replaced/dropped transactions and recovery after downtime.
 * Skipped unless RECEIPTS_TEST_ADMIN_URL points at a loopback PostgreSQL.
 */
import type pg from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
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
  type TestDatabase,
} from "./receiptTestKit.js";
import { DEFAULT_PUBLISHER_OPTIONS, ReceiptPublisher } from "./publisher.js";
import { ReceiptPublishing } from "./publishing.js";
import type { ReceiptStore } from "./store.js";

const OPTIONS = {
  ...DEFAULT_PUBLISHER_OPTIONS,
  mineTimeoutMs: 60,
  pollMs: 5,
  log: () => undefined,
};

describe.skipIf(!adminUrl)(
  "ReceiptPublisher and outbox on a local database",
  () => {
    let db: TestDatabase;
    let pool: pg.Pool;
    let store: ReceiptStore;
    let chain: FakeChain;
    let signer: FakeSigner;

    function make(
      options: {
        store?: ReceiptStore;
        chain?: FakeChain;
        signer?: FakeSigner;
        now?: () => Date;
      } = {},
    ) {
      const s = options.store ?? store;
      const c = options.chain ?? chain;
      const now = options.now ?? (() => new Date());
      const publishing = new ReceiptPublishing({
        store: s,
        chain: c,
        pinnedAddress: CONTRACT,
        publisherAddress: SENDER,
        minConfirmations: 5,
        now,
      });
      return new ReceiptPublisher(
        s,
        c,
        publishing,
        options.signer ?? signer,
        OPTIONS,
        now,
      );
    }

    /** The chain mines whatever the signer broadcasts, with `confirmations`. */
    function autoMine(
      target: FakeSigner,
      confirmations: number,
      useStore = store,
      useChain = chain,
    ) {
      target.afterBroadcast = async (hash) => {
        const open = (await useStore.outboxOpen(SENDER))!;
        useChain.set(
          hash,
          minedFor(hash, await useStore.getMany(open.receiptIds), {
            confirmations,
          }),
        );
      };
    }
    const outbox = async () =>
      (
        await pool.query(
          "SELECT transaction_hash, status, nonce::int AS nonce FROM receipt_publisher_outbox ORDER BY created_at",
        )
      ).rows;
    const statuses = async (ids: string[]) =>
      (await store.getMany(ids)).map((r) => r.status);

    beforeAll(async () => {
      db = await createTestDatabase();
      pool = db.pool();
      store = db.store();
    });
    afterAll(async () => db?.drop());
    beforeEach(async () => {
      chain = new FakeChain();
      signer = new FakeSigner();
      await pool.query(
        "TRUNCATE purchase_receipts, receipt_transactions, receipt_publisher_outbox, cottage_decoration_purchases CASCADE",
      );
    });

    describe("normal publishing", () => {
      it("publishes queued purchases in one transaction and records it as confirmed", async () => {
        const ids = [
          await queueReceipt(pool),
          await queueReceipt(pool),
          await queueReceipt(pool),
        ];
        autoMine(signer, 6);
        const publisher = make();
        await publisher.run();
        expect(signer.broadcasts).toHaveLength(1);
        expect((await outbox()).map((r) => r.status)).toEqual(["recorded"]);
        expect(await statuses(ids)).toEqual([
          "confirmed",
          "confirmed",
          "confirmed",
        ]);
        const rows = await store.getMany(ids);
        expect(new Set(rows.map((r) => r.transactionHash)).size).toBe(1);
        expect(publisher.status().lastError).toBeNull();
      });

      it("splits more than ten receipts into transactions of at most ten", async () => {
        const ids: string[] = [];
        for (let i = 0; i < 12; i += 1) ids.push(await queueReceipt(pool));
        signer.afterBroadcast = async (hash) => {
          const open = (await store.outboxOpen(SENDER))!;
          chain.set(
            hash,
            minedFor(hash, await store.getMany(open.receiptIds), {
              confirmations: 6,
            }),
          );
          signer.nextNonce += 1; // the next transaction uses the next nonce
        };
        await make().run();
        const counts = (
          await pool.query(
            "SELECT receipt_count FROM receipt_transactions ORDER BY receipt_count DESC",
          )
        ).rows.map((r) => r.receipt_count);
        expect(counts).toEqual([10, 2]);
        expect((await statuses(ids)).every((s) => s === "confirmed")).toBe(
          true,
        );
      });

      it("does nothing, and signs nothing, when nothing is queued (repeat runs too)", async () => {
        const publisher = make();
        await publisher.run();
        await publisher.run();
        await publisher.run();
        expect(signer.prepared).toHaveLength(0);
        expect(await outbox()).toEqual([]);
      });

      it("running again after a success publishes nothing twice", async () => {
        const ids = [await queueReceipt(pool)];
        autoMine(signer, 6);
        const publisher = make();
        await publisher.run();
        await publisher.run();
        await make().run();
        expect(signer.broadcasts).toHaveLength(1);
        expect(await outbox()).toHaveLength(1);
        expect(await statuses(ids)).toEqual(["confirmed"]);
      });
    });

    describe("overlapping executions (separate stores and signers, as separate processes)", () => {
      for (const sameBytes of [true, false]) {
        it(`only one transaction is sent when two runs build ${sameBytes ? "identical" : "different"} transactions`, async () => {
          const ids = [await queueReceipt(pool), await queueReceipt(pool)];
          const storeB = db.store();
          const signerB = new FakeSigner();
          if (!sameBytes) signerB.fee = signer.fee + 1n; // a different fee: a different hash
          // Both are stopped after preparing, so both get past every check.
          let ready = 0;
          let open!: () => void;
          const both = new Promise<void>((done) => (open = done));
          const barrier = async () => {
            ready += 1;
            if (ready === 2) open();
            await both;
          };
          signer.onPrepare = barrier;
          signerB.onPrepare = barrier;
          autoMine(signer, 6);
          autoMine(signerB, 6, storeB);
          const a = make();
          const b = make({ store: storeB, signer: signerB });
          await Promise.all([a.run(), b.run()]);
          const rows = await outbox();
          expect(rows).toHaveLength(1);
          expect(signer.broadcasts.length + signerB.broadcasts.length).toBe(1);
          expect(await statuses(ids)).toEqual(["confirmed", "confirmed"]);
          const loser = signer.broadcasts.length ? b : a;
          expect(loser.status().lastError).not.toBeNull();
        });
      }

      it("a second run that read the queue before the first finished cannot publish the same receipts again", async () => {
        const ids = [await queueReceipt(pool)];
        const storeB = db.store();
        const signerB = new FakeSigner();
        const staleQueue = await storeB.listPending(40); // B read the queue early
        expect(staleQueue.rows).toHaveLength(1);
        autoMine(signer, 6);
        await make().run();
        // B now builds the same batch from its stale read. The real signer's
        // simulation reverts on a recorded ID; the fake does the same.
        signerB.onPrepare = async () => {
          throw new Error("execution reverted: receipt already recorded");
        };
        const b = make({ store: storeB, signer: signerB });
        await b.run();
        expect(signerB.broadcasts).toHaveLength(0);
        expect(await outbox()).toHaveLength(1);
        expect(await statuses(ids)).toEqual(["confirmed"]);
      });
    });

    describe("a stop at every step is recoverable and never sends a second transaction", () => {
      it("after signing and recording, before broadcasting", async () => {
        const ids = [await queueReceipt(pool)];
        signer.onBroadcast = async () => {
          throw new Error("process killed");
        };
        await make().run();
        const [row] = await outbox();
        expect(row!.status).toBe("signed");
        expect(await statuses(ids)).toEqual(["queued"]);
        const first = signer.prepared[0]!;

        const next = new FakeSigner();
        autoMine(next, 6);
        await make({ signer: next, store: db.store() }).run();
        expect(next.prepared).toHaveLength(0); // no second transaction was built
        expect(next.broadcasts).toEqual([first.raw]); // the same bytes, once
        expect((await outbox()).map((r) => r.status)).toEqual(["recorded"]);
        expect(await statuses(ids)).toEqual(["confirmed"]);
      });

      it("after broadcasting, before the outbox says so", async () => {
        const ids = [await queueReceipt(pool)];
        autoMine(signer, 6);
        const real = store.outboxMark.bind(store);
        let killed = false;
        store.outboxMark = async (hash, status, error) => {
          if (status === "broadcast" && !killed) {
            killed = true;
            throw new Error("process killed");
          }
          return real(hash, status, error);
        };
        try {
          await make().run();
        } finally {
          store.outboxMark = real;
        }
        expect((await outbox()).map((r) => r.status)).toEqual(["signed"]);
        const next = new FakeSigner();
        await make({ signer: next, store: db.store() }).run();
        expect(next.prepared).toHaveLength(0);
        expect(next.broadcasts).toHaveLength(0); // found on chain: nothing re-sent
        expect((await outbox()).map((r) => r.status)).toEqual(["recorded"]);
        expect(await statuses(ids)).toEqual(["confirmed"]);
      });

      it("after the transaction was mined, before it was attached to the receipts", async () => {
        const ids = [await queueReceipt(pool)];
        autoMine(signer, 6);
        // The first look at the chain fails, as a dropped connection would.
        let failedOnce = false;
        signer.afterBroadcast = async (hash) => {
          const open = (await store.outboxOpen(SENDER))!;
          if (!failedOnce) chain.enqueue(hash, new Error("socket hang up"));
          failedOnce = true;
          chain.set(
            hash,
            minedFor(hash, await store.getMany(open.receiptIds), {
              confirmations: 6,
            }),
          );
        };
        await make().run();
        expect(new Set(signer.broadcasts).size).toBe(1); // only ever the same bytes
        expect((await outbox()).map((r) => r.status)).toEqual(["recorded"]);
        expect(await statuses(ids)).toEqual(["confirmed"]);
      });

      it("a receipt attached by the administrator in the meantime is not an error", async () => {
        const ids = [await queueReceipt(pool)];
        signer.afterBroadcast = async (hash) => {
          const open = (await store.outboxOpen(SENDER))!;
          const rows = await store.getMany(open.receiptIds);
          chain.set(hash, minedFor(hash, rows, { confirmations: 6 }));
          await store.publish({
            transactionHash: hash,
            contractAddress: CONTRACT,
            sender: SENDER,
            events: rows.map((r, i) => ({ id: r.id, logIndex: i })),
            status: "confirmed",
            blockNumber: 500,
            blockHash: hashOf("block-500"),
            gasUsed: 1n,
            effectiveGasPrice: 1n,
            now: new Date(),
          });
        };
        const publisher = make();
        await publisher.run();
        expect(publisher.status().lastError).toBeNull();
        expect((await outbox()).map((r) => r.status)).toEqual(["recorded"]);
        expect(await statuses(ids)).toEqual(["confirmed"]);
      });
    });

    describe("RPC failures", () => {
      it("an unreachable network signs nothing, reports why, and works again afterwards", async () => {
        const ids = [await queueReceipt(pool)];
        chain.amoy = false;
        const publisher = make();
        await publisher.run();
        expect(signer.prepared).toHaveLength(0);
        expect(publisher.status().lastError).toMatch(/unreachable/);
        chain.amoy = true;
        autoMine(signer, 6);
        await publisher.run();
        expect(publisher.status().lastError).toBeNull();
        expect(await statuses(ids)).toEqual(["confirmed"]);
      });

      it("a transaction the chain never shows stays open and is only ever re-sent as the same bytes", async () => {
        const ids = [await queueReceipt(pool)];
        const publisher = make(); // the fake chain never mines it
        await publisher.run();
        await publisher.run();
        await publisher.run();
        expect(signer.prepared).toHaveLength(1);
        expect(new Set(signer.broadcasts).size).toBe(1);
        expect((await outbox()).map((r) => r.status)).toEqual(["broadcast"]);
        expect(await statuses(ids)).toEqual(["queued"]);
      });

      it("a broadcast error is recorded on the outbox row, with no node address in it", async () => {
        await queueReceipt(pool);
        signer.onBroadcast = async () => {
          throw new Error(
            "fetch failed https://rpc.example/v2/SECRETKEYSECRETKEYSECRETKEY123456789",
          );
        };
        const publisher = make();
        await publisher.run();
        await publisher.run(); // the open row is re-sent and fails again
        const row = (
          await pool.query(
            "SELECT last_error, attempts FROM receipt_publisher_outbox",
          )
        ).rows[0];
        expect(row.attempts).toBeGreaterThanOrEqual(1);
        expect(String(row.last_error)).not.toMatch(/SECRETKEY|rpc\.example/);
        expect(String(publisher.status().lastError)).not.toMatch(
          /SECRETKEY|rpc\.example/,
        );
      });
    });

    describe("reverted, replaced and dropped transactions", () => {
      it("a reverted transaction closes its outbox row and leaves the receipts pending", async () => {
        const ids = [await queueReceipt(pool)];
        signer.afterBroadcast = async (hash) => {
          const open = (await store.outboxOpen(SENDER))!;
          chain.set(
            hash,
            minedFor(hash, await store.getMany(open.receiptIds), {
              success: false,
            }),
          );
        };
        const publisher = make();
        await publisher.run();
        expect((await outbox()).map((r) => r.status)).toEqual(["reverted"]);
        expect(await statuses(ids)).toEqual(["queued"]);
        expect(await store.outboxOpen(SENDER)).toBeUndefined();
        expect(publisher.status().lastError).toMatch(/reverted/);
      });

      it("a nonce used by another transaction is given up on only after the waiting time", async () => {
        const ids = [await queueReceipt(pool)];
        await make().run(); // broadcast, never mined
        signer.minedNonceValue = 8; // the account has since used nonce 7 elsewhere
        await make({ signer }).run();
        expect((await outbox()).map((r) => r.status)).toEqual(["broadcast"]); // too soon
        const later = () => new Date(Date.now() + 11 * 60_000);
        await make({ signer, now: later }).run();
        expect((await outbox())[0]!.status).toBe("dropped");
        expect(await statuses(ids)).toEqual(["queued"]);
      });

      it("a replacement at the same nonce is recorded under its own hash only", async () => {
        const ids = [await queueReceipt(pool)];
        await make().run(); // first attempt, never mined
        const first = (await outbox())[0]!.transaction_hash as string;
        signer.minedNonceValue = 8; // replaced elsewhere
        await make({
          signer,
          now: () => new Date(Date.now() + 11 * 60_000),
        }).run();
        expect((await outbox())[0]!.status).toBe("dropped");
        // The next pass builds the batch again, now at nonce 8 and a higher fee.
        signer.nextNonce = 8;
        signer.fee += 5n * 10n ** 9n;
        autoMine(signer, 6);
        await make({ signer }).run();
        const rows = await outbox();
        expect(rows.map((r) => r.status)).toEqual(["dropped", "recorded"]);
        expect(rows[1]!.transaction_hash).not.toBe(first);
        const published = await store.getMany(ids);
        expect(published[0]!.transactionHash).toBe(rows[1]!.transaction_hash);
        expect(published[0]!.status).toBe("confirmed");
      });
    });

    describe("recovery after the API slept or was down", () => {
      it("receipts queued while nothing was running are published by the next pass, in order", async () => {
        const ids: string[] = [];
        for (let i = 0; i < 4; i += 1) ids.push(await queueReceipt(pool));
        // Six hours pass with no publisher; a fresh process then starts.
        const later = () => new Date(Date.now() + 6 * 3_600_000);
        autoMine(signer, 6);
        await make({ now: later }).run();
        expect(await statuses(ids)).toEqual(Array(4).fill("confirmed"));
        expect(signer.broadcasts).toHaveLength(1);
      });

      it("a transaction left open for hours is found on chain and attached, not dropped", async () => {
        const ids = [await queueReceipt(pool)];
        await make().run(); // broadcast, then the process "slept"
        const hash = (await outbox())[0]!.transaction_hash as string;
        signer.minedNonceValue = 8; // it was mined meanwhile (nonce used by it)
        chain.set(
          hash,
          minedFor(hash, await store.getMany(ids), { confirmations: 900 }),
        );
        const fresh = new FakeSigner();
        fresh.minedNonceValue = 8;
        await make({
          signer: fresh,
          store: db.store(),
          now: () => new Date(Date.now() + 6 * 3_600_000),
        }).run();
        expect((await outbox()).map((r) => r.status)).toEqual(["recorded"]);
        expect(await statuses(ids)).toEqual(["confirmed"]);
        expect(fresh.prepared).toHaveLength(0);
      });

      it("several scheduled invocations in a row converge to one published transaction", async () => {
        const ids = [await queueReceipt(pool), await queueReceipt(pool)];
        autoMine(signer, 6);
        for (let i = 0; i < 5; i += 1)
          await make({ store: db.store(), signer: new FakeSigner() })
            .run()
            .catch(() => undefined);
        // The first invocation used its own signer without autoMine: it only
        // broadcast, and later ones re-sent the same bytes; mine it now.
        expect(await outbox()).toHaveLength(1);
        const hash = (await outbox())[0]!.transaction_hash as string;
        chain.set(
          hash,
          minedFor(hash, await store.getMany(ids), { confirmations: 6 }),
        );
        await make({ store: db.store(), signer: new FakeSigner() }).run();
        expect((await outbox()).map((r) => r.status)).toEqual(["recorded"]);
        expect(await statuses(ids)).toEqual(["confirmed", "confirmed"]);
      });
    });

    describe("the existing gates still hold", () => {
      it("refuses to sign when the account lacks SUBMITTER_ROLE or the contract is paused", async () => {
        await queueReceipt(pool);
        chain.submitter = false;
        const p1 = make();
        await p1.run();
        expect(p1.status().lastError).toMatch(/SUBMITTER_ROLE/);
        chain.submitter = true;
        chain.paused = true;
        const p2 = make();
        await p2.run();
        expect(p2.status().lastError).toMatch(/paused/);
        expect(signer.prepared).toHaveLength(0);
      });

      it("refuses an excessive fee, an excessive gas limit and an empty balance, and stores nothing", async () => {
        await queueReceipt(pool);
        signer.fee = 500n * 10n ** 9n;
        const a = make();
        await a.run();
        expect(a.status().lastError).toMatch(/Fee per gas/);
        signer.fee = 30n * 10n ** 9n;
        signer.gas = 5_000_000n;
        const b = make();
        await b.run();
        expect(b.status().lastError).toMatch(/Gas limit/);
        signer.gas = 300_000n;
        signer.funds = 1n;
        const c = make();
        await c.run();
        expect(c.status().lastError).toMatch(/too little POL/);
        expect(await outbox()).toEqual([]);
        expect(signer.broadcasts).toHaveLength(0);
      });

      it("enforces the hourly limit from the outbox, so it holds across separate runs", async () => {
        await queueReceipt(pool);
        for (let i = 0; i < OPTIONS.maxTransactionsPerHour; i += 1)
          await pool.query(
            `INSERT INTO receipt_publisher_outbox
             (transaction_hash, sender, contract_address, nonce, raw_transaction, receipt_ids, max_fee_per_gas, gas_limit, status)
           VALUES ($1, $2, $3, $4, '0x00', ARRAY['x'], 1, 1, 'recorded')`,
            [hashOf(`old-${i}`), SENDER, CONTRACT, i],
          );
        const publisher = make();
        await publisher.run();
        expect(publisher.status().lastError).toMatch(/Hourly limit/);
        expect(signer.prepared).toHaveLength(0);
      });
    });

    describe("one last look after the mining deadline", () => {
      /** A signed, unbroadcast row; the next publisher runs against `chain`. */
      async function stranded() {
        const ids = [await queueReceipt(pool)];
        signer.onBroadcast = async () => {
          throw new Error("process killed");
        };
        await make().run();
        const first = signer.prepared[0]!;
        const hash = (await outbox())[0]!.transaction_hash as string;
        const next = new FakeSigner();
        // The first look outlasts the 60 ms deadline, as a slow database does.
        chain.gate = async (_h, call) => {
          if (call === 1) await sleep(90);
        };
        return { ids, first, hash, next };
      }
      const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
      afterEach(() => {
        chain.gate = undefined;
      });

      it("records a transaction mined during the last iteration, once", async () => {
        const { ids, first, hash, next } = await stranded();
        const open = (await outbox())[0]!;
        const answer = minedFor(hash, await store.getMany(ids), {
          confirmations: 6,
        });
        chain.enqueue(hash, null as never); // the loop's look finds nothing
        chain.set(hash, answer); // the last look and later reads find it mined
        const before = chain.calls.length;
        await make({ signer: next }).run();
        // the loop's look, the one last look, and submitTransaction's own read
        expect(chain.calls.length - before).toBe(3);
        expect(next.prepared).toHaveLength(0);
        expect(next.broadcasts).toEqual([first.raw]); // same bytes, once
        expect((await outbox()).map((r) => r.status)).toEqual(["recorded"]);
        expect(open.status).toBe("signed");
        expect(await statuses(ids)).toEqual(["confirmed"]);
      });

      it("leaves a still-pending transaction broadcast, with no second send", async () => {
        const { ids, first, next } = await stranded();
        const before = chain.calls.length;
        await make({ signer: next }).run();
        expect(chain.calls.length - before).toBe(2); // exactly one last look
        expect(next.prepared).toHaveLength(0);
        expect(next.broadcasts).toEqual([first.raw]); // the last look sent nothing
        expect((await outbox()).map((r) => r.status)).toEqual(["broadcast"]);
        expect(await statuses(ids)).toEqual(["queued"]);
      });

      it("treats a failing last look as still pending and keeps the outbox intact", async () => {
        const { ids, hash, next } = await stranded();
        chain.enqueue(hash, null as never, new Error("RPC is unreachable"));
        const rows = (await outbox()).length;
        await make({ signer: next }).run();
        expect(next.prepared).toHaveLength(0);
        expect(await outbox()).toHaveLength(rows);
        expect((await outbox()).map((r) => r.status)).toEqual(["broadcast"]);
        expect(await statuses(ids)).toEqual(["queued"]);
      });
    });

    describe("the outbox table itself", () => {
      const add = (sender: string, label: string) =>
        store.outboxAdd({
          transactionHash: hashOf(label),
          sender,
          contractAddress: CONTRACT,
          nonce: 1,
          rawTransaction: "0x00",
          receiptIds: ["a"],
          maxFeePerGas: 1n,
          gasLimit: 1n,
        });

      it("allows one unresolved transaction per account, at the database level", async () => {
        await add(SENDER, "one");
        await expect(add(SENDER, "two")).rejects.toThrow(
          /receipt_publisher_outbox_open|unique/,
        );
        await add(`0x${"b3".repeat(20)}`, "other-account"); // another account is independent
        await store.outboxMark(hashOf("one"), "broadcast");
        await expect(add(SENDER, "three")).rejects.toThrow(/unique/); // broadcast is still open
        await store.outboxMark(hashOf("one"), "recorded");
        await add(SENDER, "four"); // resolved: the account may send again
        expect((await store.outboxOpen(SENDER))?.transactionHash).toBe(
          hashOf("four"),
        );
      });

      it("rejects the same transaction hash twice and an out-of-range batch", async () => {
        await add(SENDER, "dup");
        await store.outboxMark(hashOf("dup"), "recorded");
        await expect(add(SENDER, "dup")).rejects.toThrow(/duplicate|unique/);
        await expect(
          store.outboxAdd({
            transactionHash: hashOf("big"),
            sender: SENDER,
            contractAddress: CONTRACT,
            nonce: 2,
            rawTransaction: "0x00",
            receiptIds: Array(11).fill("x"),
            maxFeePerGas: 1n,
            gasLimit: 1n,
          }),
        ).rejects.toThrow(/check/);
      });

      it("counts attempts: broadcast adds one, a note adds one, other marks add none", async () => {
        await add(SENDER, "count");
        await store.outboxMark(hashOf("count"), "broadcast");
        await store.outboxNote(hashOf("count"), "x".repeat(500));
        await store.outboxMark(hashOf("count"), "recorded");
        const row = (
          await pool.query(
            "SELECT attempts, length(last_error) AS n FROM receipt_publisher_outbox",
          )
        ).rows[0];
        expect(row.attempts).toBe(2);
        expect(
          await store.outboxCountSince(SENDER, new Date(Date.now() - 60_000)),
        ).toBe(1);
        expect(
          await store.outboxCountSince(SENDER, new Date(Date.now() + 60_000)),
        ).toBe(0);
      });
    });
  },
);
