import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeEventTopics, parseAbi } from "viem";
import { loadChainIndexerFromEnv } from "./config.js";
import { FailoverAmoyRpcClient, MockAmoyRpcClient } from "./rpc.js";
import { ChainIndexerService } from "./service.js";
import { JsonFileIndexerStore } from "./store.js";

const PAYMENT_ROUTER_ABI = parseAbi([
  "event PurchasePaymentReceived(bytes32 indexed purchaseReference, address indexed payer, address indexed recipient, uint256 amountWei)",
]);

const EVENT_WALLET = "0x9999999999999999999999999999999999999999";
const ROUTER = "0x8888888888888888888888888888888888888888";
const PLAYER_ADDR = "0x1111111111111111111111111111111111111111";

describe("ChainIndexerService — Amoy indexer, checkpoints, failover & reorg (FB-25)", () => {
  it("fails over from primary RPC to fallback RPC and calculates exact gas fees", async () => {
    const primary = new MockAmoyRpcClient();
    primary.failAllCalls = true;

    const fallback = new MockAmoyRpcClient();
    const txHash = `0x${"a".repeat(64)}`;
    const ref = `0x${"b".repeat(64)}` as `0x${string}`;
    const topics = encodeEventTopics({
      abi: PAYMENT_ROUTER_ABI,
      eventName: "PurchasePaymentReceived",
      args: {
        purchaseReference: ref,
        payer: PLAYER_ADDR,
        recipient: EVENT_WALLET,
      },
    });
    const data = encodeAbiParameters(
      [{ type: "uint256" }],
      [15000000000000000n],
    );

    fallback.addBlock(
      {
        number: 100,
        hash: `0x${"1".repeat(64)}`,
        parentHash: `0x${"0".repeat(64)}`,
        timestampIso: "2026-11-24T10:00:00.000Z",
        transactions: [
          {
            hash: txHash,
            from: PLAYER_ADDR,
            to: ROUTER,
            valueWei: "15000000000000000",
            input: "0x",
          },
        ],
      },
      [
        {
          transactionHash: txHash,
          status: "success",
          blockNumber: 100,
          gasUsed: "52400",
          effectiveGasPriceWei: "30000000000",
          logs: [
            {
              address: ROUTER,
              topics: topics as readonly `0x${string}`[],
              data,
            },
          ],
        },
      ],
    );
    fallback.addBlock({
      number: 101,
      hash: `0x${"2".repeat(64)}`,
      parentHash: `0x${"1".repeat(64)}`,
      timestampIso: "2026-11-24T10:00:04.000Z",
      transactions: [],
    });

    const rpc = new FailoverAmoyRpcClient(primary, fallback);
    const indexer = new ChainIndexerService(rpc, undefined, {
      enabled: true,
      eventWalletAddress: EVENT_WALLET,
      paymentRouterAddress: ROUTER,
      startBlock: 100,
      minConfirmations: 2,
    });

    const res = await indexer.pollNextBatch();
    expect(res.processedBlocks).toBe(2);
    expect(res.ingestedTransactions).toBe(1);

    const health = indexer.getHealth();
    expect(health.primaryRpcHealthy).toBe(false);
    expect(health.primaryFailures).toBeGreaterThanOrEqual(1);
    expect(health.fallbackRpcHealthy).toBe(true);
    expect(health.fallbackFailures).toBe(0);
    expect(health.activeRpc).toBe("fallback");

    const indexed = indexer.store.getTransaction(txHash);
    expect(indexed?.gasFeeWei).toBe("1572000000000000"); // 52400 * 30 gwei
    expect(indexed?.status).toBe("confirmed");
    expect(indexed?.purpose).toBe("purchase");
    expect(indexed?.paymentReference).toBe(ref);
  });

  it("resumes from durable disk checkpoints and keeps backfill idempotent", async () => {
    const dir = mkdtempSync(join(tmpdir(), "fb-idx-"));
    const storePath = join(dir, "indexer.json");
    try {
      const rpc = new MockAmoyRpcClient();
      const txHash = `0x${"c".repeat(64)}`;
      rpc.addBlock(
        {
          number: 50,
          hash: `0x${"5".repeat(64)}`,
          parentHash: `0x${"4".repeat(64)}`,
          timestampIso: "2026-11-24T11:00:00.000Z",
          transactions: [
            {
              hash: txHash,
              from: EVENT_WALLET,
              to: PLAYER_ADDR,
              valueWei: "1000000000000000",
              input: "0x",
            },
          ],
        },
        [
          {
            transactionHash: txHash,
            status: "success",
            blockNumber: 50,
            gasUsed: "21000",
            effectiveGasPriceWei: "25000000000",
            logs: [],
          },
        ],
      );

      const store1 = new JsonFileIndexerStore(storePath);
      const indexer1 = new ChainIndexerService(rpc, store1, {
        enabled: true,
        eventWalletAddress: EVENT_WALLET,
        startBlock: 50,
        minConfirmations: 1,
      });
      await indexer1.pollNextBatch();

      // Restart with new store & indexer instance
      const store2 = new JsonFileIndexerStore(storePath);
      const indexer2 = new ChainIndexerService(rpc, store2, {
        enabled: true,
        eventWalletAddress: EVENT_WALLET,
        startBlock: 50,
        minConfirmations: 1,
      });
      expect(indexer2.store.getCheckpoint().lastProcessedBlock).toBe(50);

      // Idempotent backfill does not duplicate transactions
      await indexer2.backfillRange(50, 50);
      expect(indexer2.store.listTransactions()).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("detects chain reorganizations and marks orphaned transactions as reorged", async () => {
    const rpc = new MockAmoyRpcClient();
    const txHash = `0x${"d".repeat(64)}`;
    rpc.addBlock(
      {
        number: 20,
        hash: `0x${"e".repeat(64)}`,
        parentHash: `0x${"0".repeat(64)}`,
        timestampIso: "2026-11-24T12:00:00.000Z",
        transactions: [
          {
            hash: txHash,
            from: EVENT_WALLET,
            to: PLAYER_ADDR,
            valueWei: "1000000000000000",
            input: "0x",
          },
        ],
      },
      [
        {
          transactionHash: txHash,
          status: "success",
          blockNumber: 20,
          gasUsed: "21000",
          effectiveGasPriceWei: "25000000000",
          logs: [],
        },
      ],
    );

    const indexer = new ChainIndexerService(rpc, undefined, {
      enabled: true,
      eventWalletAddress: EVENT_WALLET,
      startBlock: 20,
      minConfirmations: 1,
      reorgLookbackBlocks: 5,
    });
    await indexer.pollNextBatch();
    expect(indexer.store.getTransaction(txHash)?.status).toBe("confirmed");

    // Reorg replaces block 20 with a different canonical hash & empty transactions
    rpc.addBlock({
      number: 20,
      hash: `0x${"f".repeat(64)}`,
      parentHash: `0x${"0".repeat(64)}`,
      timestampIso: "2026-11-24T12:00:05.000Z",
      transactions: [],
    });

    const next = await indexer.pollNextBatch();
    expect(next.reorgDetected).toBe(true);
    expect(indexer.store.getTransaction(txHash)?.status).toBe("reorged");
  });

  it("loads production indexer config from env and enforces Polygon Amoy chainId", async () => {
    expect(loadChainIndexerFromEnv({ CHAIN_INDEXER_ENABLED: "false" })).toBe(
      null,
    );

    expect(() =>
      loadChainIndexerFromEnv({ CHAIN_INDEXER_ENABLED: "true" }),
    ).toThrow(/POLYGON_AMOY_RPC_PRIMARY_SECRET_REF/);

    expect(() =>
      loadChainIndexerFromEnv({
        CHAIN_INDEXER_ENABLED: "true",
        POLYGON_AMOY_CHAIN_ID: "1",
        POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "https://primary.example",
      }),
    ).toThrow(/80002/);

    const dir = mkdtempSync(join(tmpdir(), "fb-idx-env-"));
    try {
      const mock = new MockAmoyRpcClient();
      const loaded = loadChainIndexerFromEnv(
        {
          CHAIN_INDEXER_ENABLED: "true",
          POLYGON_AMOY_CHAIN_ID: "80002",
          POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "https://primary.example",
          POLYGON_AMOY_RPC_FALLBACK_SECRET_REF: "https://fallback.example",
          CHAIN_INDEXER_STATE_PATH: join(dir, "checkpoint.json"),
          CHAIN_INDEXER_START_BLOCK: "100",
          CHAIN_INDEXER_MIN_CONFIRMATIONS: "3",
          EVENT_WALLET_ADDRESS: EVENT_WALLET,
        },
        undefined,
        () => mock,
      );

      expect(loaded).not.toBeNull();
      await loaded!.indexer.verifyChainId();

      mock.chainId = 137;
      await expect(loaded!.indexer.verifyChainId()).rejects.toThrow(/80002/);

      const loop = loaded!.indexer.startPollLoop(60_000, 10);
      loop.stop();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
