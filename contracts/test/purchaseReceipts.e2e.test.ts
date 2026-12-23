/**
 * Purchase to confirmed receipt, end to end: the real API and tracker, a real
 * PostgreSQL and a local chain with Amoy's chain ID. Account 1 (`owner`)
 * deploys and administers from "MetaMask"; account 2 (`stranger`, standing in
 * for the automated publisher) holds only SUBMITTER_ROLE. Faults are injected
 * between the API and the chain. Test keys only: they are Hardhat's public
 * development accounts.
 *
 * Needs TEST_DATABASE_URL: a throwaway server this test may create databases
 * on. Never point it at real data. Skipped without it.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, afterEach, before, describe, it } from "node:test";
import {
  publishCall,
  RECEIPT_ABI,
  type ChainOverview,
  type PendingReceipt,
  type PurchaseHistory,
  type ReceiptVerification,
} from "@frostbound/contracts";
import { RECEIPT_ARTIFACT } from "@frostbound/contracts/receipt-artifact";
import { network } from "hardhat";
import pg from "pg";
import {
  createPublicClient,
  custom,
  encodeFunctionData,
  keccak256,
  toHex,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { polygonAmoy } from "viem/chains";
import {
  InMemorySessionResolver,
  type AuthenticatedPlayer,
} from "../../apps/api/src/middleware/auth.js";
import {
  ViemReceiptChain,
  type ReceiptChain,
} from "../../apps/api/src/modules/receipts/chain.js";
import { receiptsFromEnv } from "../../apps/api/src/modules/receipts/config.js";
import { ReceiptPublishing } from "../../apps/api/src/modules/receipts/publishing.js";
import {
  ReceiptPublisher,
  DEFAULT_PUBLISHER_OPTIONS,
  signerFromAccount,
  type PublisherOptions,
  type ReceiptSigner,
} from "../../apps/api/src/modules/receipts/publisher.js";
import { createReceiptRecorder } from "../../apps/api/src/modules/receipts/recorder.js";
import { ReceiptStore } from "../../apps/api/src/modules/receipts/store.js";
import {
  DEFAULT_TRACKER_OPTIONS,
  ReceiptTracker,
} from "../../apps/api/src/modules/receipts/tracker.js";
import { createApiServer } from "../../apps/api/src/server.js";

const url = process.env.TEST_DATABASE_URL;
const migrations = new URL("../../apps/api/migrations/", import.meta.url);
const migration = (name: string) =>
  readFileSync(new URL(name, migrations), "utf8");

const connection = await network.create({ override: { chainId: 80002 } });
const { viem, provider } = connection;
// Account 1 (owner) deploys and administers; account 2 publishes.
const [owner, stranger] = await viem.getWalletClients();
const testClient = await viem.getTestClient();
// Hardhat's published development keys: worthless, never real ones.
const DEV_KEYS = {
  account2:
    "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  account4:
    "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
} as const;
const localSigner = (key: Hex): ReceiptSigner =>
  signerFromAccount(privateKeyToAccount(key), custom(provider));
const publisherOptions = (
  over: Partial<PublisherOptions> = {},
): PublisherOptions => ({
  ...DEFAULT_PUBLISHER_OPTIONS,
  maxBatchesPerRun: 20,
  mineTimeoutMs: 5_000,
  pollMs: 50,
  droppedAfterMs: 0,
  ...over,
});
const client = createPublicClient({
  chain: polygonAmoy,
  transport: custom(provider),
  cacheTime: 0,
  pollingInterval: 10,
});

const ITEMS = [
  "warm_lantern",
  "pine_wreath",
  "potted_fir",
  "golden_star",
  "silver_bell",
  "glass_bauble",
  "snowflake_ornament",
  "icicle_lights",
  "wooden_sled",
  "toy_sack",
  "velvet_ribbon",
  "knit_scarf",
  "gumdrop_jar",
  "swirl_lollipop",
  "yard_snowman",
];

describe("purchase receipts end to end", { skip: !url }, () => {
  let server: pg.Pool;
  let pool: pg.Pool;
  const open: (() => Promise<unknown>)[] = [];
  const database = `fb_receipts_${randomBytes(4).toString("hex")}`;

  before(async () => {
    server = new pg.Pool({ connectionString: url });
    await server.query(`CREATE DATABASE ${database}`);
    const target = new URL(url!);
    target.pathname = `/${database}`;
    pool = new pg.Pool({ connectionString: target.toString(), max: 5 });
    await pool.query(
      "CREATE TABLE schema_migrations (version text PRIMARY KEY)",
    );
    for (const name of readdirSync(migrations)
      .filter((file) => file.endsWith(".sql"))
      .sort())
      await pool.query(migration(name));
  });

  // A failed test must not leave its API listening.
  afterEach(async () => {
    await Promise.all(open.splice(0).map((close) => close()));
  });

  after(async () => {
    await pool?.end();
    await server?.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await server?.end();
  });

  /** A fresh contract, API and players; account 1 owns, account 2 publishes. */
  async function world() {
    await testClient.setAutomine(true);
    await pool.query(
      `TRUNCATE purchase_receipts, receipt_transactions, chain_contracts,
         receipt_publisher_outbox,
         purchase_refunds, cottage_decoration_purchases, inventory_grants,
         resource_operations, resource_ledger_entries, player_balances
         CASCADE`,
    );
    const me = owner!.account.address;
    const contract = await viem.deployContract("FrostBoundPurchaseReceipt", [
      me,
      me,
      86_400,
    ]);
    const real = new ViemReceiptChain(client);
    // Each test may replace a method to stand in for a failing RPC.
    const faults: Partial<ReceiptChain> = {};
    const chain = new Proxy(real, {
      get(target, key) {
        const value =
          (faults as Record<string | symbol, unknown>)[key] ??
          Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as ReceiptChain;

    let clock = Date.now();
    const store = new ReceiptStore(pool);
    const tracker = new ReceiptTracker(
      store,
      chain,
      { ...DEFAULT_TRACKER_OPTIONS, minConfirmations: 5 },
      () => new Date(clock),
    );
    const publishing = new ReceiptPublishing({
      store,
      chain,
      pinnedAddress: contract.address,
      minConfirmations: 5,
      adminAddress: me.toLowerCase(),
      publisherAddress: stranger!.account.address.toLowerCase(),
      now: () => new Date(clock),
    });

    const auth = new InMemorySessionResolver();
    const session = (
      playerId: string,
      roles: AuthenticatedPlayer["roles"] = [],
    ) =>
      auth.registerSession(playerId, {
        playerId,
        eligibilityStatus: "eligible",
        accountStatus: "active",
        roles,
      });
    session("player_alice");
    session("player_bob");
    session("player_admin", ["admin"]);
    await pool.query(
      `INSERT INTO player_balances (player_id, resource, quantity)
       VALUES ('player_alice', 'snowflakes', 100000),
              ('player_bob', 'snowflakes', 100000)`,
    );

    const api = createApiServer({
      databasePool: pool,
      auth,
      // The test drives the administrator routes in bursts; the production
      // default (10 a minute) is covered by the guard's own tests.
      security: { chainAdminPerMinute: 100_000 },
      receipts: {
        recorder: createReceiptRecorder(
          "test-only-pseudonym-secret-0123456789",
        ),
        chain,
        tracker,
        publishing,
        adminAddress: me.toLowerCase(),
        publisherAddress: stranger!.account.address.toLowerCase(),
        minConfirmations: 5,
      },
    });
    await api.ready;
    await new Promise<void>((done) => api.listen(0, done));
    const base = `http://localhost:${(api.address() as AddressInfo).port}`;
    open.push(
      () =>
        new Promise<void>((done) => {
          api.close(() => done());
          api.closeAllConnections();
        }),
    );

    async function call<T>(who: string, path: string, body?: unknown) {
      const response = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: {
          authorization: `Bearer ${who}`,
          "content-type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const payload = (await response.json()) as {
        data: T;
        error?: { code: string };
      };
      return {
        status: response.status,
        data: payload.data,
        code: payload.error?.code,
      };
    }
    const buy = (who: string, itemId: string, key = `${who}-${itemId}`) =>
      call<{ snowflakesBalance: number }>(
        who,
        "/v1/me/cottage/decoration-purchases",
        { itemId, idempotencyKey: key.padEnd(8, "_") },
      );
    const history = async (who = "player_alice") =>
      (await call<PurchaseHistory>(who, "/v1/me/purchases")).data.entries;
    const rows = async () =>
      (
        await pool.query(
          "SELECT * FROM purchase_receipts ORDER BY created_at, id",
        )
      ).rows;
    const overview = async () =>
      (await call<ChainOverview>("player_admin", "/v1/admin/chain")).data;
    const mine = (blocks = 1) => testClient.mine({ blocks });
    /** What the administrator's page sends from MetaMask. */
    const send = async (
      receipts: PendingReceipt[],
      options: { gas?: bigint } = {},
    ) =>
      owner!.sendTransaction({
        to: contract.address,
        data: publishCall(receipts).data,
        ...(options.gas ? { gas: options.gas } : {}),
      });
    const submit = (hash: string, who = "player_admin") =>
      call<{ receiptCount: number }>(who, "/v1/admin/chain/transactions", {
        transactionHash: hash,
      });
    /** Publishes the oldest `count` pending receipts in one transaction. */
    const publish = async (count: number) => {
      const { pending } = await overview();
      const chosen = pending.slice(0, count);
      const hash = await send(chosen);
      return { hash, chosen, answer: await submit(hash) };
    };
    const track = () => tracker.run();
    /** Mines blocks and tracks until the chain's answer is final. */
    const settle = async (blocks = 5) => {
      await mine(blocks);
      await track();
    };
    const events = () =>
      client.getContractEvents({
        address: contract.address,
        abi: contract.abi,
        eventName: "PurchaseRecorded",
        fromBlock: 0n,
      });

    return {
      contract,
      chain,
      faults,
      store,
      tracker,
      call,
      buy,
      history,
      rows,
      overview,
      mine,
      send,
      submit,
      publish,
      track,
      settle,
      events,
      wait: (ms: number) => (clock += ms),
    };
  }

  /** Rows as stored, without the bookkeeping time of the last touch. */
  const stable = (rows: Record<string, unknown>[]) =>
    rows.map((row) => {
      const rest = { ...row };
      delete rest.updated_at;
      return rest;
    });

  const verify = (
    w: Awaited<ReturnType<typeof world>>,
    id: string,
    who = "player_alice",
  ) =>
    w.call<ReceiptVerification>(who, `/v1/me/purchases/receipts/${id}/verify`);

  it("keeps a purchase pending, then publishes and confirms it", async () => {
    const w = await world();
    assert.equal((await w.buy("player_alice", "warm_lantern")).status, 200);

    let [entry] = await w.history();
    assert.equal(entry!.receipt!.status, "pending");
    assert.equal(entry!.receipt!.transactionHash, null);
    assert.ok(entry!.itemName.length > 0);
    assert.equal(
      (await verify(w, entry!.receipt!.receiptId)).data.verified,
      false,
    );
    const overview = await w.overview();
    assert.equal(overview.contractSource, "environment");
    assert.equal(overview.pending.length, 1);
    assert.equal(overview.confirmationsRequired, 5);
    assert.equal(overview.maxPerTransaction, 10);
    // Nothing reaches the chain on its own: there is no signer.
    assert.equal((await w.events()).length, 0);

    const { hash, answer } = await w.publish(1);
    assert.equal(answer.status, 200);
    assert.equal(answer.data.receiptCount, 1);
    [entry] = await w.history();
    assert.equal(entry!.receipt!.status, "pending"); // one block, not five
    assert.equal(entry!.receipt!.transactionHash, hash);
    assert.equal(entry!.receipt!.blockNumber, null);
    assert.equal(
      (await verify(w, entry!.receipt!.receiptId)).data.verified,
      false,
    );

    await w.settle(3);
    assert.equal((await w.history())[0]!.receipt!.status, "pending");
    await w.settle(1);
    [entry] = await w.history();
    const receipt = entry!.receipt!;
    assert.equal(receipt.status, "confirmed");
    assert.equal(
      receipt.transactionUrl,
      `https://amoy.polygonscan.com/tx/${hash}`,
    );
    assert.equal(
      receipt.contractAddress!.toLowerCase(),
      w.contract.address.toLowerCase(),
    );
    assert.equal(receipt.logIndex, 0);
    assert.ok(receipt.blockNumber! > 0);

    const mined = await client.getTransaction({ hash });
    assert.equal(
      mined.from.toLowerCase(),
      owner!.account.address.toLowerCase(),
    );
    assert.equal(mined.value, 0n);
    const [event] = (await w.events()) as unknown as {
      args: Record<string, unknown>;
    }[];
    assert.equal(event!.args.purchaseId, receipt.event.purchaseId);
    assert.equal(event!.args.itemReference, keccak256(toHex("warm_lantern")));
    assert.equal(Number(event!.args.snowflakesSpent), entry!.snowflakes);
    assert.equal((await verify(w, receipt.receiptId)).data.verified, true);
    const text = JSON.stringify(entry);
    assert.equal(text.includes("player_alice"), false);
    assert.equal(text.includes("signed"), false);
    const saved = (await w.rows())[0];
    assert.equal(saved.sender, owner!.account.address.toLowerCase());
    assert.equal(saved.transaction_hash, hash);
    assert.ok(Number(saved.block_number) > 0);
    const [tx] = (await w.overview()).transactions;
    assert.equal(tx!.status, "confirmed");
    assert.equal(tx!.receiptCount, 1);
  });

  it("publishes ten purchases in one transaction, each verifiable alone", async () => {
    const w = await world();
    for (const item of ITEMS.slice(0, 5)) {
      await w.buy("player_alice", item);
      await w.buy("player_bob", item);
    }
    const { hash, chosen, answer } = await w.publish(10);
    assert.equal(answer.status, 200);
    assert.equal(answer.data.receiptCount, 10);
    assert.equal(new Set(chosen.map((r) => r.receiptId)).size, 10);
    await w.settle(5);

    const saved = await w.rows();
    assert.equal(new Set(saved.map((r) => r.transaction_hash)).size, 1);
    assert.equal(saved[0].transaction_hash, hash);
    assert.deepEqual(
      saved.map((r) => r.log_index).sort((a, b) => a - b),
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    );
    assert.equal((await w.events()).length, 10);
    for (const who of ["player_alice", "player_bob"])
      for (const entry of await w.history(who)) {
        assert.equal(entry.receipt!.status, "confirmed");
        assert.equal(entry.receipt!.transactionHash, hash);
        assert.equal(
          (await verify(w, entry.receipt!.receiptId, who)).data.verified,
          true,
        );
      }
    const indexes = (await w.history("player_alice")).map(
      (e) => e.receipt!.logIndex,
    );
    assert.equal(new Set(indexes).size, 5);
    const gas = (await client.getTransactionReceipt({ hash })).gasUsed;
    assert.ok(gas < 400_000n, `${gas}`);
  });

  it("needs two transactions for eleven, three for twenty-three", async () => {
    const w = await world();
    for (let i = 0; i < 23; i += 1) {
      const who = i % 2 ? "player_bob" : "player_alice";
      assert.equal(
        (await w.buy(who, ITEMS[i % ITEMS.length]!, `${who}-${i}`)).status,
        200,
      );
    }
    const all = (await w.overview()).pending;
    assert.equal(all.length, 23);
    // Eleven in one call: refused before it reaches the chain, and by the contract.
    assert.throws(() => publishCall(all.slice(0, 11)), /At most 10/);
    await assert.rejects(
      owner!.sendTransaction({
        to: w.contract.address,
        data: encodeEleven(all.slice(0, 11)),
      }),
    );
    assert.equal((await w.overview()).pending.length, 23);

    const sizes = [];
    for (const count of [10, 10, 3]) {
      const { answer } = await w.publish(count);
      assert.equal(answer.status, 200);
      sizes.push(answer.data.receiptCount);
      assert.equal(
        (await w.overview()).pending.length,
        23 - sizes.reduce((a, b) => a + b, 0),
      );
    }
    assert.deepEqual(sizes, [10, 10, 3]);
    await w.settle(5);
    assert.equal(
      new Set((await w.rows()).map((r) => r.transaction_hash)).size,
      3,
    );
    assert.equal((await w.events()).length, 23);
    assert.equal((await w.overview()).pendingTotal, 0);
    assert.equal((await w.overview()).counts.confirmed, 23);
  });

  it("never publishes a receipt twice", async () => {
    const w = await world();
    await w.buy("player_alice", "warm_lantern");
    await w.buy("player_alice", "pine_wreath");
    const { hash, chosen } = await w.publish(2);
    await w.settle(5);
    const before = stable(await w.rows());

    // The same hash again changes nothing.
    assert.equal((await w.submit(hash)).status, 200);
    assert.deepEqual(stable(await w.rows()), before);
    // Two at once: still one transaction row and one set of receipts.
    await Promise.all([w.submit(hash), w.submit(hash)]);
    assert.equal(
      (await pool.query("SELECT count(*)::int AS n FROM receipt_transactions"))
        .rows[0].n,
      1,
    );

    // The chain refuses a second event for the same ID...
    await assert.rejects(w.send([chosen[0]!]));
    // ...even if the attempt is mined and reverts.
    await testClient.setAutomine(false);
    const reverted = await w.send([chosen[0]!], { gas: 300_000n });
    await w.mine(1);
    await testClient.setAutomine(true);
    assert.equal(
      (await client.getTransactionReceipt({ hash: reverted })).status,
      "reverted",
    );
    const answer = await w.submit(reverted);
    assert.equal(answer.status, 422);
    assert.equal(answer.code, "TRANSACTION_FAILED");
    assert.deepEqual(stable(await w.rows()), before);
    assert.equal((await w.events()).length, 2);
    assert.equal((await w.overview()).pending.length, 0);
  });

  it("refuses transactions that are not what they claim", async () => {
    const w = await world();
    await w.buy("player_alice", "warm_lantern");
    const { pending } = await w.overview();
    const real = pending[0]!;
    const mineRow = async () => (await w.rows())[0];

    // Not mined, or not a transaction at all.
    assert.equal(
      (await w.submit("0x" + "ab".repeat(32))).code,
      "TRANSACTION_NOT_MINED",
    );
    assert.equal((await w.submit("nonsense")).status, 400);
    // Only the administrator may ask.
    assert.equal(
      (await w.submit("0x" + "ab".repeat(32), "player_alice")).status,
      403,
    );

    // A receipt the database never made.
    const forged = {
      ...real,
      receiptId: `0x${randomBytes(32).toString("hex")}`,
    };
    assert.equal(
      (await w.submit(await w.send([forged]))).code,
      "UNKNOWN_RECEIPT",
    );
    // Right ID, wrong amount.
    const altered = { ...real, snowflakes: real.snowflakes + 1 };
    assert.equal(
      (await w.submit(await w.send([altered]))).code,
      "RECEIPT_MISMATCH",
    );
    // Right event, another contract.
    const other = await viem.deployContract("FrostBoundPurchaseReceipt", [
      owner!.account.address,
      owner!.account.address,
      0,
    ]);
    const elsewhere = await owner!.sendTransaction({
      to: other.address,
      data: publishCall([real]).data,
    });
    assert.equal((await w.submit(elsewhere)).code, "WRONG_CONTRACT");
    // A plain transfer of nothing.
    const plain = await owner!
      .sendTransaction({
        to: w.contract.address,
        data: "0x",
      })
      .catch(() => null);
    if (plain) assert.equal((await w.submit(plain)).status, 422);
    // Wrong sender: an account without the submitter role cannot publish.
    await assert.rejects(
      stranger!.sendTransaction({
        to: w.contract.address,
        data: publishCall([real]).data,
      }),
    );
    assert.equal((await mineRow()).status, "queued");
    assert.equal((await mineRow()).transaction_hash, null);
    // Only the forged and the altered event reached the real contract.
    assert.equal((await w.events()).length, 2);
  });

  it("copes with the RPC being down, and says nothing secret", async () => {
    const w = await world();
    await w.buy("player_alice", "golden_star");
    const hash = await w.send((await w.overview()).pending);
    w.faults.getTransaction = async () => {
      throw new Error("fetch failed https://rpc.example/v2/secret-api-key");
    };
    const down = await w.submit(hash);
    assert.equal(down.status, 503);
    assert.equal(down.code, "CHAIN_UNAVAILABLE");
    assert.equal(JSON.stringify(down).includes("secret-api-key"), false);
    assert.equal((await w.rows())[0].status, "queued");
    assert.equal((await w.history())[0]!.receipt!.status, "pending");

    delete w.faults.getTransaction;
    assert.equal((await w.submit(hash)).status, 200);
    // A tracked transaction is left as it was, with a clean note.
    w.faults.getTransaction = async () => {
      throw new Error("RPC timeout at https://rpc.example/v2/secret-api-key");
    };
    await w.track();
    const [tx] = (await pool.query("SELECT * FROM receipt_transactions")).rows;
    assert.equal(tx.status, "confirming");
    assert.equal(tx.last_error, "RPC timeout at [rpc]");
    assert.equal((await w.rows())[0].status, "confirming");
    w.faults.assertAmoy = async () => {
      throw new Error("network down");
    };
    await assert.rejects(w.track());
    delete w.faults.getTransaction;
    delete w.faults.assertAmoy;
    await w.settle(5);
    assert.equal((await w.history())[0]!.receipt!.status, "confirmed");
  });

  it("refuses a chain that is not Polygon Amoy", async () => {
    const w = await world();
    await w.buy("player_alice", "golden_star");
    const hash = await w.send((await w.overview()).pending);
    w.faults.assertAmoy = async () => {
      throw new Error("RPC is on chain 137, not Polygon Amoy");
    };
    assert.equal((await w.submit(hash)).status, 503);
    assert.equal((await w.rows())[0].status, "queued");
  });

  it("puts receipts back to pending if their transaction vanishes before it is final", async () => {
    const w = await world();
    await w.buy("player_alice", "warm_lantern");
    const before = await testClient.snapshot();
    const { hash } = await w.publish(1);
    await w.settle(2);
    assert.equal((await w.rows())[0].status, "confirming");

    // A reorganisation: the block is gone and the transaction with it.
    await testClient.revert({ id: before });
    assert.equal((await w.events()).length, 0);
    await w.track();
    let [row] = await w.rows();
    // One miss is only noted: a stale node cannot undo a confirmation.
    assert.equal(row.status, "confirming");
    assert.notEqual(row.block_number, null);
    // A second miss, one confirm-gap later, does undo it.
    w.wait(6 * 60_000);
    await w.track();
    [row] = await w.rows();
    assert.equal(row.status, "confirming");
    assert.equal(row.block_number, null);
    assert.equal((await w.history())[0]!.receipt!.status, "pending");
    assert.equal((await verify(w, row.id)).data.verified, false);

    // It does not come back: after the grace period it is pending again.
    w.wait(31 * 60_000);
    // Un-confirming replaced the first note, so giving up needs a fresh pair of
    // observations a confirm-gap apart.
    await w.track();
    [row] = await w.rows();
    assert.equal(row.status, "confirming");
    w.wait(6 * 60_000);
    await w.track();
    [row] = await w.rows();
    assert.equal(row.status, "queued");
    assert.equal(row.transaction_hash, null);
    const [tx] = (await w.overview()).transactions;
    assert.equal(tx!.status, "dropped");
    assert.equal(tx!.transactionHash, hash);
    // ...and can be published again, as one new transaction.
    const again = await w.publish(1);
    assert.equal(again.answer.status, 200);
    await w.settle(5);
    assert.equal((await w.history())[0]!.receipt!.status, "confirmed");
    assert.equal((await w.events()).length, 1);
  });

  it("puts a confirmed receipt back after a deep reorganisation", async () => {
    const w = await world();
    await w.buy("player_alice", "warm_lantern");
    const before = await testClient.snapshot();
    await w.publish(1);
    await w.settle(5);
    assert.equal((await w.history())[0]!.receipt!.status, "confirmed");

    await testClient.revert({ id: before });
    await w.track();
    // One miss is only noted: a stale node cannot undo a confirmation.
    assert.equal((await w.history())[0]!.receipt!.status, "confirmed");
    // A second miss, one confirm-gap later, does undo it.
    w.wait(6 * 60_000);
    await w.track();
    const entry = (await w.history())[0]!;
    assert.equal(entry.receipt!.status, "pending");
    assert.equal(entry.receipt!.confirmedAt, null);
    assert.equal(entry.receipt!.blockNumber, null);
    assert.equal(
      (await verify(w, entry.receipt!.receiptId)).data.verified,
      false,
    );
  });

  it("rejects a transaction that reverted and leaves its receipts pending", async () => {
    const w = await world();
    await w.buy("player_alice", "warm_lantern");
    const { pending } = await w.overview();
    // Mined with too little gas, so it fails on chain.
    await testClient.setAutomine(false);
    const hash = await w.send(pending, { gas: 40_000n });
    await w.mine(1);
    await testClient.setAutomine(true);
    const answer = await w.submit(hash);
    assert.equal(answer.status, 422);
    assert.equal(answer.code, "TRANSACTION_FAILED");
    assert.equal((await w.rows())[0].status, "queued");
    assert.equal((await w.overview()).pending.length, 1);
    // A fresh transaction goes through.
    assert.equal((await w.publish(1)).answer.status, 200);
  });

  it("lets a player see only their own receipts", async () => {
    const w = await world();
    await w.buy("player_alice", "warm_lantern");
    await w.buy("player_bob", "pine_wreath");
    await w.publish(2);
    await w.settle(5);
    const alice = (await w.history("player_alice"))[0]!.receipt!;
    const bob = (await w.history("player_bob"))[0]!.receipt!;
    assert.deepEqual((await w.history("player_alice")).length, 1);

    // Another player's receipt is not theirs to open...
    assert.equal((await verify(w, bob.receiptId, "player_alice")).status, 404);
    assert.equal((await verify(w, alice.receiptId, "player_bob")).status, 404);
    // ...and what is public on chain names nobody.
    const onChain = await w.events();
    const text = JSON.stringify(onChain, (_k, v) =>
      typeof v === "bigint" ? v.toString() : v,
    );
    for (const word of ["player_alice", "player_bob", "alice", "bob", "@"])
      assert.equal(text.includes(word), false, word);
    assert.notEqual(alice.event.playerReference, bob.event.playerReference);
    assert.match(alice.event.playerReference, /^0x[0-9a-f]{64}$/);
    // Players cannot reach the administrator's pages.
    assert.equal((await w.call("player_alice", "/v1/admin/chain")).status, 403);
    assert.equal(
      (
        await w.call("player_alice", "/v1/admin/chain/deployment", {
          transactionHash: "0x" + "00".repeat(32),
        })
      ).status,
      403,
    );
  });

  it("records only a deployment by the pinned administrator with the pinned publisher", async () => {
    const w = await world();
    const adminAddress = owner!.account.address;
    const publisherAddress = stranger!.account.address;
    const third = (await viem.getWalletClients())[2]!;
    const pinned = (over: Record<string, string | undefined> = {}) =>
      new ReceiptPublishing({
        store: w.store,
        chain: w.chain,
        minConfirmations: 5,
        adminAddress: adminAddress.toLowerCase(),
        publisherAddress: publisherAddress.toLowerCase(),
        ...over,
      });
    // No pinned contract: the server must learn it from a verified deployment.
    assert.equal(await pinned().contract(), null);
    assert.equal((await w.overview()).contractSource, "environment");
    assert.equal(
      (await w.overview()).expectedAdmin,
      adminAddress.toLowerCase(),
    );

    const deploy = (from: typeof owner, args: [string, string, number]) =>
      from!.deployContract({
        abi: RECEIPT_ARTIFACT.abi as never,
        bytecode: RECEIPT_ARTIFACT.bytecode as Hex,
        args,
      });
    const record = (h: string) =>
      w.call("player_admin", "/v1/admin/chain/deployment", {
        transactionHash: h,
      });

    // The right deployment: account 1 admin, account 2 submitter.
    const good = await deploy(owner, [adminAddress, publisherAddress, 86_400]);
    assert.equal((await record(good)).code, "NOT_CONFIRMED");
    await w.mine(5);
    assert.equal((await record(good)).status, 200);
    const rows = (await pool.query("SELECT * FROM chain_contracts")).rows;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].deployer, adminAddress.toLowerCase());
    assert.equal((await record(good)).status, 200); // again: still one
    assert.equal(
      (await pool.query("SELECT 1 FROM chain_contracts")).rowCount,
      1,
    );
    assert.equal((await pinned().contract())!.source, "deployment");
    // Account 2 got the submitter role and nothing else; account 1 the opposite.
    const deployed = await viem.getContractAt(
      "FrostBoundPurchaseReceipt",
      rows[0].address,
    );
    const roles = async (who: string) => [
      await deployed.read.hasRole([
        await deployed.read.SUBMITTER_ROLE(),
        who as Hex,
      ]),
      await deployed.read.hasRole([
        await deployed.read.PAUSER_ROLE(),
        who as Hex,
      ]),
      await deployed.read.hasRole([
        await deployed.read.DEFAULT_ADMIN_ROLE(),
        who as Hex,
      ]),
    ];
    assert.deepEqual(await roles(publisherAddress), [true, false, false]);
    assert.deepEqual(await roles(adminAddress), [false, true, true]);

    const refused = async (
      hash: string,
      code: string,
      publishing = pinned(),
    ) => {
      await w.mine(5);
      await assert.rejects(publishing.recordDeployment(hash), { code });
    };
    // Not a deployment, or other code.
    const registry = (
      await viem.sendDeploymentTransaction("FrostBoundRegistry", [
        adminAddress,
        publisherAddress,
        0,
      ])
    ).deploymentTransaction.hash;
    await refused(registry, "WRONG_CONTRACT");
    const plain = await owner!.sendTransaction({
      to: publisherAddress,
      value: 0n,
    });
    await refused(plain, "NOT_A_DEPLOYMENT");
    // One wallet holding both roles: refused, because account 2 lacks the role.
    await refused(
      await deploy(owner, [adminAddress, adminAddress, 0]),
      "ROLES_NOT_ASSIGNED",
    );
    // A different publisher than the pinned one.
    await refused(
      await deploy(owner, [adminAddress, third.account.address, 0]),
      "ROLES_NOT_ASSIGNED",
    );
    // Deployed from account 2, or from some third wallet, even if it names the
    // right addresses or itself as admin.
    await refused(
      await deploy(stranger, [adminAddress, publisherAddress, 0]),
      "WRONG_ADMIN",
    );
    await refused(
      await deploy(third, [third.account.address, publisherAddress, 0]),
      "WRONG_ADMIN",
    );
    // Both addresses must be configured, and must differ.
    const hash = await deploy(owner, [adminAddress, publisherAddress, 1]);
    await refused(
      hash,
      "DEPLOYMENT_NOT_CONFIGURED",
      pinned({ adminAddress: undefined }),
    );
    await refused(
      hash,
      "DEPLOYMENT_NOT_CONFIGURED",
      pinned({ publisherAddress: undefined }),
    );
    await refused(
      hash,
      "DEPLOYMENT_NOT_CONFIGURED",
      pinned({ publisherAddress: adminAddress.toLowerCase() }),
    );
    assert.equal(
      (await pool.query("SELECT 1 FROM chain_contracts")).rowCount,
      1,
    );
  });

  /** Account 2 publishes automatically; account 1 only administers. */
  async function twoAccounts() {
    const w = await world();
    const admin = owner!.account.address;
    const publisherWallet = stranger!;
    const contract = await viem.deployContract("FrostBoundPurchaseReceipt", [
      admin,
      publisherWallet.account.address,
      86_400,
    ]);
    const publishing = new ReceiptPublishing({
      store: w.store,
      chain: w.chain,
      pinnedAddress: contract.address,
      minConfirmations: 5,
      adminAddress: admin.toLowerCase(),
      publisherAddress: publisherWallet.account.address.toLowerCase(),
      now: () => new Date(w.wait(0)),
    });
    /** A fresh publisher object, as after a restart: only the database remains. */
    const make = (
      signer: ReceiptSigner = localSigner(DEV_KEYS.account2),
      over: Partial<PublisherOptions> = {},
    ) =>
      new ReceiptPublisher(
        w.store,
        w.chain,
        publishing,
        signer,
        publisherOptions(over),
        // The tracker's clock: its writes are refused if the publisher stamps
        // rows from a later one (the stale-write guard).
        () => new Date(w.wait(0)),
      );
    const publisher = make();
    return { w, contract, publishing, publisher, publisherWallet, make };
  }

  it("publishes by itself in batches of ten from the publisher account", async () => {
    const { w, contract, publisher, publisherWallet } = await twoAccounts();
    for (let i = 0; i < 23; i += 1) {
      const who = i % 2 ? "player_bob" : "player_alice";
      assert.equal(
        (await w.buy(who, ITEMS[i % ITEMS.length]!, `${who}-${i}`)).status,
        200,
      );
    }
    await publisher.run();
    assert.equal(publisher.status().lastError, null);
    const rows = await w.rows();
    assert.equal(rows.length, 23);
    assert.ok(rows.every((r) => r.status === "confirming"));
    const perTransaction = new Map<string, number>();
    for (const r of rows)
      perTransaction.set(
        r.transaction_hash,
        (perTransaction.get(r.transaction_hash) ?? 0) + 1,
      );
    assert.deepEqual(
      [...perTransaction.values()].sort((a, b) => b - a),
      [10, 10, 3],
    );
    // Every transaction came from account 2, never from the administrator.
    const senders = await pool.query(
      "SELECT DISTINCT sender FROM receipt_transactions",
    );
    assert.deepEqual(
      senders.rows.map((r) => r.sender),
      [publisherWallet.account.address.toLowerCase()],
    );
    // Five blocks later the tracker confirms them; a second run sends nothing.
    await w.mine(5);
    await w.track();
    assert.ok((await w.rows()).every((r) => r.status === "confirmed"));
    const before = await w.mine(0).then(() => w.rows());
    await publisher.run();
    assert.equal((await w.rows()).length, before.length);
    assert.equal(
      (await pool.query("SELECT count(*)::int AS n FROM receipt_transactions"))
        .rows[0].n,
      3,
    );
    const logs = await client.getContractEvents({
      address: contract.address,
      abi: contract.abi,
      eventName: "PurchaseRecorded",
      fromBlock: 0n,
    });
    assert.equal(logs.length, 23);
  });

  it("keeps the administrator unable to publish and the publisher unable to administer", async () => {
    const { contract, publisherWallet } = await twoAccounts();
    const submitterRole = await contract.read.SUBMITTER_ROLE();
    assert.equal(
      await contract.read.hasRole([submitterRole, owner!.account.address]),
      false,
    );
    const adminRole = await contract.read.DEFAULT_ADMIN_ROLE();
    assert.equal(
      await contract.read.hasRole([adminRole, publisherWallet.account.address]),
      false,
    );
    await assert.rejects(
      publisherWallet.writeContract({
        address: contract.address,
        abi: contract.abi,
        functionName: "pause",
      }),
    );
  });

  it("sends nothing while the publisher lacks the role or the contract is paused", async () => {
    const { w, contract, publisher } = await twoAccounts();
    await w.buy("player_alice", ITEMS[0]!, "alice-lonely");
    // A publisher whose account was never made a submitter.
    const nobody = new ReceiptPublisher(
      w.store,
      w.chain,
      new ReceiptPublishing({
        store: w.store,
        chain: w.chain,
        pinnedAddress: contract.address,
        minConfirmations: 5,
      }),
      localSigner(DEV_KEYS.account4),
      publisherOptions({ maxBatchesPerRun: 5, mineTimeoutMs: 1_000 }),
    );
    await nobody.run();
    assert.match(nobody.status().lastError ?? "", /SUBMITTER_ROLE/);
    assert.equal(nobody.status().isSubmitter, false);

    await owner!.writeContract({
      address: contract.address,
      abi: contract.abi,
      functionName: "pause",
    });
    await publisher.run();
    assert.match(publisher.status().lastError ?? "", /paused/);
    assert.ok((await w.rows()).every((r) => r.status === "queued"));
    assert.equal(
      (await pool.query("SELECT 1 FROM receipt_transactions")).rowCount,
      0,
    );
    await owner!.writeContract({
      address: contract.address,
      abi: contract.abi,
      functionName: "unpause",
    });
    await publisher.run();
    assert.equal(publisher.status().lastError, null);
    assert.ok((await w.rows()).every((r) => r.status === "confirming"));
  });

  /** A signer that dies at a chosen moment, like a crashing process. */
  const crashing = (when: "before-broadcast" | "after-broadcast") => {
    const real = localSigner(DEV_KEYS.account2);
    let armed = true;
    return {
      ...real,
      address: real.address,
      async broadcast(raw: string) {
        if (armed && when === "before-broadcast") {
          armed = false;
          throw new Error("process crashed before broadcast");
        }
        await real.broadcast(raw);
        if (armed) {
          armed = false;
          throw new Error("process crashed after broadcast");
        }
      },
    } satisfies ReceiptSigner;
  };

  const buyMany = async (
    w: Awaited<ReturnType<typeof world>>,
    count: number,
  ) => {
    for (let i = 0; i < count; i += 1) {
      const who = i % 2 ? "player_bob" : "player_alice";
      assert.equal(
        (await w.buy(who, ITEMS[i % ITEMS.length]!, `${who}-${i}`)).status,
        200,
      );
    }
  };
  const onChain = async (
    w: Awaited<ReturnType<typeof world>>,
    contract: { address: `0x${string}`; abi: readonly unknown[] },
  ) =>
    (
      await client.getContractEvents({
        address: contract.address,
        abi: contract.abi as never,
        eventName: "PurchaseRecorded",
        fromBlock: 0n,
      })
    ).length;

  it("recovers after a crash before the transaction was broadcast", async () => {
    const { w, contract, make } = await twoAccounts();
    await buyMany(w, 12);
    await make(crashing("before-broadcast")).run();
    // Signed and written down, never sent: nothing on chain, receipts queued.
    assert.equal(await onChain(w, contract), 0);
    const open = (
      await pool.query(
        "SELECT status FROM receipt_publisher_outbox ORDER BY created_at",
      )
    ).rows;
    assert.deepEqual(
      open.map((r) => r.status),
      ["signed"],
    );
    assert.ok((await w.rows()).every((r) => r.status === "queued"));

    // A brand new process finishes that same transaction first, then the rest.
    const restarted = make();
    await restarted.run();
    assert.equal(restarted.status().lastError, null);
    assert.equal(await onChain(w, contract), 12);
    const hashes = new Set((await w.rows()).map((r) => r.transaction_hash));
    assert.equal(hashes.size, 2);
    assert.deepEqual(
      (
        await pool.query("SELECT DISTINCT status FROM receipt_publisher_outbox")
      ).rows.map((r) => r.status),
      ["recorded"],
    );
  });

  it("recovers after a crash once the transaction is already on chain", async () => {
    const { w, contract, make } = await twoAccounts();
    await buyMany(w, 10);
    await make(crashing("after-broadcast")).run();
    // On chain, but the database does not know yet.
    assert.equal(await onChain(w, contract), 10);
    assert.ok((await w.rows()).every((r) => r.status === "queued"));

    const restarted = make();
    await restarted.run();
    assert.equal(restarted.status().lastError, null);
    // Attached, not sent again: still ten events and one transaction.
    assert.equal(await onChain(w, contract), 10);
    assert.ok((await w.rows()).every((r) => r.status === "confirming"));
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM receipt_publisher_outbox",
        )
      ).rows[0].n,
      1,
    );
    await w.mine(5);
    await w.track();
    assert.ok((await w.rows()).every((r) => r.status === "confirmed"));
  });

  it("never sends a second batch while one is unresolved, even from two processes", async () => {
    const { w, contract, make } = await twoAccounts();
    await buyMany(w, 3);
    await make(crashing("before-broadcast")).run();
    // The unresolved row blocks a second signed batch at the database.
    await assert.rejects(
      w.store.outboxAdd({
        transactionHash: `0x${"7".repeat(64)}`,
        sender: localSigner(DEV_KEYS.account2).address,
        contractAddress: contract.address,
        nonce: 99,
        rawTransaction: "0x00",
        receiptIds: ["x"],
        maxFeePerGas: 1n,
        gasLimit: 1n,
      }),
      /receipt_publisher_outbox_open|duplicate key/,
    );
    // Two processes racing to recover still record each receipt once.
    await Promise.all([make().run(), make().run()]);
    assert.equal(await onChain(w, contract), 3);
    assert.equal(new Set((await w.rows()).map((r) => r.id)).size, 3);
  });

  it("gives up on a transaction whose nonce was taken, and sends the batch again", async () => {
    const { w, contract, make } = await twoAccounts();
    await buyMany(w, 2);
    const signer = localSigner(DEV_KEYS.account2);
    await make(crashing("before-broadcast")).run();
    // Something else used that nonce, so the signed bytes can never land.
    const stolen = privateKeyToAccount(DEV_KEYS.account2);
    const other = viem.getWalletClients();
    void other;
    const { raw } = await signer.prepare({
      to: stranger!.account.address,
      data: "0x",
    });
    await signer.broadcast(raw);
    await w.mine(1);
    assert.equal(stolen.address.toLowerCase(), signer.address);
    await pool.query(
      "UPDATE receipt_publisher_outbox SET updated_at = now() - interval '1 hour'",
    );
    const restarted = make();
    await restarted.run();
    assert.equal(restarted.status().lastError, null);
    assert.equal(await onChain(w, contract), 2);
    assert.deepEqual(
      (
        await pool.query(
          "SELECT status FROM receipt_publisher_outbox ORDER BY created_at",
        )
      ).rows.map((r) => r.status),
      ["dropped", "recorded"],
    );
  });

  it("refuses a fee above the ceiling, a gas limit above the ceiling and an empty account", async () => {
    const { w, contract, make } = await twoAccounts();
    await buyMany(w, 3);
    const tooPricey = make(undefined, { maxFeePerGasWei: 1n });
    await tooPricey.run();
    assert.match(
      tooPricey.status().lastError ?? "",
      /ceiling.*gwei|gwei.*ceiling/,
    );
    const tooBig = make(undefined, { maxGasPerTransaction: 21_000n });
    await tooBig.run();
    assert.match(tooBig.status().lastError ?? "", /Gas limit/);
    // Nothing was signed, recorded or sent.
    assert.equal(
      (await pool.query("SELECT 1 FROM receipt_publisher_outbox")).rowCount,
      0,
    );
    assert.equal(await onChain(w, contract), 0);
    // An account with no POL stops before signing a record.
    const poor = privateKeyToAccount(`0x${"11".repeat(32)}`);
    const publisher = make(signerFromAccount(poor, custom(provider)));
    await publisher.run();
    assert.ok(publisher.status().lastError);
    assert.equal(await onChain(w, contract), 0);
  });

  it("stops at its hourly limit", async () => {
    const { w, contract, make } = await twoAccounts();
    await buyMany(w, 22);
    const limited = make(undefined, { maxTransactionsPerHour: 2 });
    await limited.run();
    assert.match(limited.status().lastError ?? "", /Hourly limit of 2/);
    assert.equal(await onChain(w, contract), 20);
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM receipt_publisher_outbox",
        )
      ).rows[0].n,
      2,
    );
  });

  it("accepts a deployment whose submitter is the publisher account", async () => {
    const { w, publishing, publisherWallet } = await twoAccounts();
    const me = owner!.account.address;
    const hash = await owner!.deployContract({
      abi: RECEIPT_ARTIFACT.abi as never,
      bytecode: RECEIPT_ARTIFACT.bytecode as Hex,
      args: [me, publisherWallet.account.address, 86_400],
    });
    await w.mine(5);
    const saved = await publishing.recordDeployment(hash);
    assert.equal(saved.deployer, me.toLowerCase());
    // Deployed with the wrong submitter: refused.
    const wrong = await owner!.deployContract({
      abi: RECEIPT_ARTIFACT.abi as never,
      bytecode: RECEIPT_ARTIFACT.bytecode as Hex,
      args: [me, me, 86_400],
    });
    await w.mine(5);
    await assert.rejects(publishing.recordDeployment(wrong), {
      code: "ROLES_NOT_ASSIGNED",
    });
  });

  it("registers a deployment with recording off, creating no receipt and keeping publishing blocked", async () => {
    await pool.query(
      `TRUNCATE purchase_receipts, receipt_transactions, chain_contracts,
         receipt_publisher_outbox,
         purchase_refunds, cottage_decoration_purchases, inventory_grants,
         resource_operations, resource_ledger_entries, player_balances
         CASCADE`,
    );
    await testClient.setAutomine(true);
    const adminAddress = owner!.account.address;
    const publisherAddress = stranger!.account.address;
    // What the real configuration yields with both flags off. The RPC is the
    // in-process chain, which an environment URL cannot reach.
    const fromEnv = receiptsFromEnv(
      {
        PURCHASE_RECEIPTS_ENABLED: "false",
        PURCHASE_RECEIPT_PUBLISHER_ENABLED: "false",
        POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "http://127.0.0.1:1",
        RECEIPT_ADMIN_ADDRESS: adminAddress,
        RECEIPT_PUBLISHER_ADDRESS: publisherAddress,
      },
      pool,
    );
    assert.ok(fromEnv.chain && fromEnv.publishing);
    assert.equal(fromEnv.recorder, undefined);
    assert.equal(fromEnv.tracker, undefined);
    assert.equal(fromEnv.publisher, undefined);
    const chain = new ViemReceiptChain(client);
    const setup = {
      ...fromEnv,
      chain,
      publishing: new ReceiptPublishing({
        store: new ReceiptStore(pool),
        chain,
        minConfirmations: 5,
        adminAddress: fromEnv.adminAddress,
        publisherAddress: fromEnv.publisherAddress,
      }),
    };

    const auth = new InMemorySessionResolver();
    for (const [id, roles] of [
      ["player_alice", []],
      ["player_admin", ["admin"]],
    ] as const)
      auth.registerSession(id, {
        playerId: id,
        eligibilityStatus: "eligible",
        accountStatus: "active",
        roles: [...roles],
      });
    await pool.query(
      `INSERT INTO player_balances (player_id, resource, quantity)
       VALUES ('player_alice', 'snowflakes', 100000)`,
    );
    const api = createApiServer({
      databasePool: pool,
      auth,
      security: { chainAdminPerMinute: 100_000 },
      receipts: setup,
    });
    await api.ready;
    await new Promise<void>((done) => api.listen(0, done));
    const base = `http://localhost:${(api.address() as AddressInfo).port}`;
    open.push(
      () =>
        new Promise<void>((done) => {
          api.close(() => done());
          api.closeAllConnections();
        }),
    );
    const call = async <T = Record<string, unknown>>(
      who: string,
      path: string,
      body?: unknown,
    ) => {
      const response = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: {
          authorization: `Bearer ${who}`,
          "content-type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const payload = (await response.json()) as {
        data: T;
        error?: { code: string };
      };
      return {
        status: response.status,
        data: payload.data,
        code: payload.error?.code,
      };
    };

    const before = (
      await call<ChainOverview>("player_admin", "/v1/admin/chain")
    ).data;
    assert.equal(before.enabled, false);
    assert.equal(before.rpcConfigured, true);
    assert.equal(before.expectedAdmin, adminAddress.toLowerCase());
    assert.equal(before.publisher?.address, publisherAddress.toLowerCase());
    assert.equal(before.contractAddress, null);

    // The right deployment is registered...
    const hash = await owner!.deployContract({
      abi: RECEIPT_ARTIFACT.abi as never,
      bytecode: RECEIPT_ARTIFACT.bytecode as Hex,
      args: [adminAddress, publisherAddress, 86_400],
    });
    await testClient.mine({ blocks: 5 });
    const register = (who: string, transactionHash: string) =>
      call(who, "/v1/admin/chain/deployment", { transactionHash });
    assert.equal((await register("player_alice", hash)).status, 403);
    const done = await register("player_admin", hash);
    assert.equal(done.status, 200);
    // ...and its validation is as strict as with recording on.
    const wrong = await owner!.deployContract({
      abi: RECEIPT_ARTIFACT.abi as never,
      bytecode: RECEIPT_ARTIFACT.bytecode as Hex,
      args: [adminAddress, adminAddress, 86_400],
    });
    await testClient.mine({ blocks: 5 });
    assert.equal(
      (await register("player_admin", wrong)).code,
      "ROLES_NOT_ASSIGNED",
    );
    assert.equal(
      (await pool.query("SELECT 1 FROM chain_contracts")).rowCount,
      1,
    );

    const after = (await call<ChainOverview>("player_admin", "/v1/admin/chain"))
      .data;
    assert.equal(after.enabled, false);
    assert.equal(
      after.contractAddress,
      (done.data as { address: string }).address,
    );
    assert.equal(after.contractSource, "deployment");
    assert.equal(after.deployment?.deployer, adminAddress.toLowerCase());
    assert.equal(after.publisher?.isSubmitter, true);
    assert.equal(after.paused, false);

    // A purchase still works and leaves no receipt at all.
    const bought = await call(
      "player_alice",
      "/v1/me/cottage/decoration-purchases",
      {
        itemId: "warm_lantern",
        idempotencyKey: "alice-lantern-1",
      },
    );
    assert.equal(bought.status, 200);
    for (const table of ["purchase_receipts", "receipt_transactions"])
      assert.equal(
        (await pool.query(`SELECT 1 FROM ${table}`)).rowCount,
        0,
        table,
      );
    assert.equal(
      (await call("player_alice", "/v1/me/purchases")).data.enabled,
      false,
    );

    // Recording a published batch stays blocked, for admins too.
    const publish = (who: string) =>
      call(who, "/v1/admin/chain/transactions", { transactionHash: hash });
    const blocked = await publish("player_admin");
    assert.equal(blocked.status, 409);
    assert.equal(blocked.code, "RECEIPTS_DISABLED");
    assert.equal((await publish("player_alice")).status, 403);
    assert.equal(
      (await pool.query("SELECT 1 FROM receipt_transactions")).rowCount,
      0,
    );
  });

  it("charges and records once, however often it is asked", async () => {
    const w = await world();
    const balances = [];
    for (let i = 0; i < 3; i += 1)
      balances.push(
        (await w.buy("player_alice", "pine_wreath")).data.snowflakesBalance,
      );
    await Promise.all([
      w.buy("player_alice", "potted_fir"),
      w.buy("player_alice", "potted_fir"),
    ]);
    assert.equal(new Set(balances).size, 1);
    assert.equal((await w.rows()).length, 2);
    assert.equal((await w.overview()).pending.length, 2);
  });

  it("never lets the chain fail or undo a settled purchase", async () => {
    const w = await world();
    for (const method of [
      "getTransaction",
      "assertAmoy",
      "getBlockNumber",
      "isPaused",
    ])
      (w.faults as Record<string, unknown>)[method] = async () => {
        throw new Error("everything is down");
      };
    const balance = (await w.buy("player_alice", "golden_star")).data
      .snowflakesBalance;
    assert.equal(typeof balance, "number");
    assert.equal((await w.history()).length, 1);
    assert.equal((await w.rows()).length, 1);
    // The administrator's page still loads, saying only that it cannot ask.
    const overview = await w.overview();
    assert.equal(overview.pending.length, 1);
    assert.equal(overview.paused, null);
  });

  it("rolls the whole purchase back if the receipt cannot be written", async () => {
    const w = await world();
    await pool.query(
      `CREATE FUNCTION refuse_receipt() RETURNS trigger LANGUAGE plpgsql
         AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$;
       CREATE TRIGGER refuse BEFORE INSERT ON purchase_receipts
         FOR EACH ROW EXECUTE FUNCTION refuse_receipt()`,
    );
    const state = async () =>
      (
        await pool.query(`SELECT
          (SELECT quantity::int FROM player_balances
           WHERE player_id = 'player_alice') AS balance,
          (SELECT count(*)::int FROM inventory_grants) AS grants,
          (SELECT count(*)::int FROM cottage_decoration_purchases) AS bought,
          (SELECT count(*)::int FROM resource_ledger_entries) AS entries,
          (SELECT count(*)::int FROM resource_operations) AS operations`)
      ).rows[0];
    const untouched = await state();
    assert.equal((await w.buy("player_alice", "warm_lantern")).status, 500);
    assert.deepEqual(await state(), untouched);

    await pool.query("DROP TRIGGER refuse ON purchase_receipts");
    await pool.query("DROP FUNCTION refuse_receipt()");
    // The same request, with the same key, now goes through once.
    assert.equal((await w.buy("player_alice", "warm_lantern")).status, 200);
    assert.equal((await w.rows()).length, 1);
    assert.equal((await state()).bought, 1);
  });

  it("cannot be made to overspend by buying two things at once", async () => {
    const w = await world();
    const price = async (item: string) =>
      (await w.buy("player_bob", item)).data.snowflakesBalance;
    const lantern = 100_000 - (await price("warm_lantern"));
    await pool.query(
      `UPDATE player_balances SET quantity = $1
       WHERE player_id = 'player_alice'`,
      [lantern],
    );
    const results = await Promise.all(
      ["warm_lantern", "pine_wreath", "potted_fir", "golden_star"].map((item) =>
        w.buy("player_alice", item),
      ),
    );
    const bought = results.filter((r) => r.status === 200).length;
    const spent = await pool.query(
      `SELECT COALESCE(sum(snowflake_price), 0)::int AS spent,
              count(*)::int AS n
       FROM cottage_decoration_purchases WHERE player_id = 'player_alice'`,
    );
    const left = await pool.query(
      `SELECT quantity::int AS n FROM player_balances
       WHERE player_id = 'player_alice'`,
    );
    assert.equal(spent.rows[0].n, bought);
    assert.equal(left.rows[0].n, lantern - spent.rows[0].spent);
    assert.ok(left.rows[0].n >= 0);
    const receipts = (await w.rows()).filter(
      (r) => r.player_id === "player_alice",
    );
    assert.equal(receipts.length, bought);
  });

  it("publishes a refund on its own, after its purchase is confirmed", async () => {
    const w = await world();
    await w.buy("player_alice", "knit_scarf");
    const sourcePurchaseId = (await w.history())[0]!.id;
    const refunded = await w.call("player_admin", "/v1/admin/refunds", {
      playerId: "player_alice",
      sourcePurchaseId,
      reason: "wrong item",
    });
    assert.equal(refunded.status, 200);
    let { pending } = await w.overview();
    assert.deepEqual(
      pending.map((r) => r.kind),
      ["purchase", "refund"],
    );
    assert.equal(pending[0]!.blocked, null);
    assert.ok(pending[1]!.blocked);
    assert.throws(() => publishCall(pending), /on its own/);

    await w.publish(1);
    // Mined but not final: the refund still waits, whatever the chain says.
    const early = await w.send([pending[1]!]);
    assert.equal((await w.submit(early)).code, "PURCHASE_NOT_CONFIRMED");
    await w.settle(5);
    ({ pending } = await w.overview());
    assert.equal(pending[0]!.kind, "refund");
    assert.equal(pending[0]!.blocked, null);

    // The refund is already on chain from the early send; follow it by hash.
    assert.equal((await w.submit(early)).status, 200);
    await w.settle(5);
    const rows = await w.rows();
    assert.equal(rows[1].status, "confirmed");
    assert.equal(rows[1].parent_id, rows[0].id);
    const [entry] = await w.history();
    assert.equal(entry!.refund!.receipt!.event.purchaseId, rows[0].id);
    assert.equal(entry!.refund!.receipt!.status, "confirmed");
    assert.equal(await w.contract.read.refundOf([rows[0].id]), rows[1].id);
    assert.equal((await verify(w, rows[1].id)).data.verified, true);
  });

  it("migrates twice, keeps old receipts and rolls back without touching purchases", async () => {
    const w = await world();
    await w.buy("player_alice", "gumdrop_jar");
    const count = async (table: string) =>
      (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
    // A receipt the old signing worker had sent but never confirmed.
    await pool.query(
      `UPDATE purchase_receipts SET status = 'submitted', sender = '0xold',
         signer_nonce = 7, transaction_hash = '0x${"cd".repeat(32)}'`,
    );
    await pool.query(migration("0011_receipt_publishing.sql"));
    await pool.query(migration("0011_receipt_publishing.sql"));
    const [kept] = (await pool.query("SELECT * FROM purchase_receipts")).rows;
    assert.equal(kept.status, "queued");
    assert.equal(kept.transaction_hash, null);
    assert.equal(await count("purchase_receipts"), 1);

    await w.publish(1);
    await w.settle(5);
    await pool.query(migration("rollback/0011_receipt_publishing.sql"));
    assert.equal(await count("cottage_decoration_purchases"), 1);
    assert.equal(await count("player_balances"), 2);
    assert.equal(await count("purchase_receipts"), 1);
    assert.equal(
      (await pool.query("SELECT status FROM purchase_receipts")).rows[0].status,
      "queued",
    );
    await assert.rejects(count("receipt_transactions"), /does not exist/);
    await pool.query(migration("0011_receipt_publishing.sql"));
    assert.equal(await count("receipt_transactions"), 0);

    await pool.query(migration("rollback/0011_receipt_publishing.sql"));
    await pool.query(migration("rollback/0010_purchase_receipts.sql"));
    assert.equal(await count("cottage_decoration_purchases"), 1);
    await assert.rejects(count("purchase_receipts"), /does not exist/);
    await pool.query(migration("0010_purchase_receipts.sql"));
    await pool.query(migration("0011_receipt_publishing.sql"));
    assert.equal(await count("purchase_receipts"), 0);
  });
});

/** Eleven purchases in one call, as no page would send them. */
function encodeEleven(receipts: PendingReceipt[]): Hex {
  return encodeFunctionData({
    abi: RECEIPT_ABI,
    functionName: "recordPurchases",
    args: [
      receipts.map((r) => ({
        purchaseId: r.receiptId as Hex,
        playerReference: r.playerReference as Hex,
        itemReference: r.itemReference as Hex,
        snowflakesSpent: BigInt(r.snowflakes),
        purchasedAt: BigInt(r.at),
        schemaVersion: r.schemaVersion,
      })),
    ],
  });
}
