import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { ActivityService } from "../modules/activities/service.js";
import { CottageService } from "../modules/cottage/service.js";
import { DiaryService } from "../modules/diary/service.js";
import { InventoryService } from "../modules/inventory/service.js";
import { MarketService } from "../modules/market/service.js";
import { ProgressionService } from "../modules/progression/service.js";
import {
  PostgresInventoryGrantSink,
  PurchaseService,
} from "../modules/purchases/service.js";
import { WalletService } from "../modules/wallet/service.js";
import { ResourceLedgerService } from "../modules/activities/ledger.js";
import { WishesService } from "../modules/wishes/service.js";
import { createPostgresPlayerRepository } from "../players/repository.js";
import { createRuntimePool } from "./pool.js";

const TEST_ACCOUNT = privateKeyToAccount(generatePrivateKey());
const RECIPIENT = "0x9999999999999999999999999999999999999999";
const ROUTER = "0x8888888888888888888888888888888888888888";

const databaseUrl = process.env.DATABASE_URL_POOLED;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("PostgreSQL persistence", () => {
  const pool = databaseUrl ? createRuntimePool(databaseUrl) : undefined;
  const requirePool = () => {
    if (!pool) {
      throw new Error("DATABASE_URL_POOLED is required for persistence tests");
    }
    return pool;
  };

  afterAll(async () => {
    await pool?.end();
  });

  it("reopens player profiles and idempotent balances from a fresh repository", async () => {
    const databasePool = requirePool();
    const uniqueId = randomUUID();
    const authUid = `persistence-test-${uniqueId}`;
    const playerId = `persistence-test-${uniqueId}`;
    const players = createPostgresPlayerRepository(databasePool);
    const created = await players.getOrCreate(
      {
        authUid,
        collegeEmail: `persistence-test-${uniqueId}@example.invalid`,
      },
      new Date().toISOString(),
    );
    const updated = await players.update(
      created.id,
      { displayName: `Persisted ${uniqueId}` },
      new Date().toISOString(),
    );
    expect(updated.id).toBe(created.id);

    const ledgerInput = {
      playerId,
      grants: [{ resource: "snowflakes" as const, quantity: 2 }],
      sourceType: "admin_adjustment" as const,
      sourceId: "persistence-test",
      reason: "Persistence integration test",
      idempotencyKey: uniqueId,
      timestamp: new Date().toISOString(),
    };
    const firstLedger = new ResourceLedgerService(databasePool);
    await firstLedger.initialize();
    const firstEntries = await firstLedger.credit(ledgerInput);

    const reopenedPlayer = await createPostgresPlayerRepository(
      databasePool,
    ).findById(created.id);
    const reopenedLedger = new ResourceLedgerService(databasePool);
    await reopenedLedger.initialize();
    const replay = await reopenedLedger.credit(ledgerInput);

    expect(reopenedPlayer?.displayName).toBe(`Persisted ${uniqueId}`);
    expect(reopenedLedger.getBalanceOf(playerId, "snowflakes")).toBe(2);
    expect(replay.map((entry) => entry.id)).toEqual(
      firstEntries.map((entry) => entry.id),
    );
    expect(reopenedLedger.getLedgerEntries(playerId).items).toHaveLength(1);
  });

  it("reopens fulfilled purchases and grants without duplicating inventory", async () => {
    const databasePool = requirePool();
    const playerId = `purchase-test-${randomUUID()}`;
    const now = new Date();
    const wallet = new WalletService({
      appOrigin: "http://localhost:5173",
      pool: databasePool,
    });
    await wallet.initialize();
    const nonce = await wallet.issueNonce(playerId, {
      address: TEST_ACCOUNT.address,
    });
    const signature = await TEST_ACCOUNT.signMessage({
      message: nonce.message,
    });
    await wallet.verifySiwe(playerId, { message: nonce.message, signature });

    const market = new MarketService(wallet, {
      recipientAddress: RECIPIENT,
      pool: databasePool,
    });
    await market.initialize();
    const quote = await market.createQuote(
      playerId,
      { itemId: "pine_wreath" },
      now,
    );
    const grants = new PostgresInventoryGrantSink(databasePool);
    await grants.initialize();
    const policy = { minConfirmations: 2, routerAddress: ROUTER };
    const purchases = new PurchaseService(
      market,
      grants,
      policy,
      () => now,
      databasePool,
    );
    await purchases.initialize();

    const observation = {
      hash: `0x${randomUUID().replaceAll("-", "").padEnd(64, "0")}`,
      chainId: 80002,
      receiptStatus: "success" as const,
      confirmations: 3,
      blockNumber: 123,
      blockTimestamp: now.toISOString(),
      from: TEST_ACCOUNT.address,
      to: ROUTER,
      valueWei: quote.amountWei,
      paymentReference: quote.paymentReference,
      eventPayer: TEST_ACCOUNT.address,
      eventRecipient: RECIPIENT,
      eventAmountWei: quote.amountWei,
    };

    const fulfilled = await purchases.processChainObservation(observation);
    expect(fulfilled?.status).toBe("FULFILLED");
    expect(grants.getOwnedItems(playerId)).toHaveLength(1);

    const reopenedMarket = new MarketService(
      new WalletService({ pool: databasePool }),
      {
        recipientAddress: RECIPIENT,
        pool: databasePool,
      },
    );
    await reopenedMarket.initialize();
    const reopenedGrants = new PostgresInventoryGrantSink(databasePool);
    await reopenedGrants.initialize();
    const reopenedPurchases = new PurchaseService(
      reopenedMarket,
      reopenedGrants,
      policy,
      () => now,
      databasePool,
    );
    await reopenedPurchases.initialize();
    const replay = await reopenedPurchases.processChainObservation(observation);

    expect(replay?.status).toBe("FULFILLED");
    expect(reopenedPurchases.listPurchasesForPlayer(playerId)).toHaveLength(1);
    expect(reopenedGrants.getOwnedItems(playerId)).toHaveLength(1);
  });

  it("reopens activity, cottage, private diary, private wishes, and achievements", async () => {
    const databasePool = requirePool();
    const playerId = `game-state-test-${randomUUID()}`;
    const now = new Date();
    const grants = new PostgresInventoryGrantSink(databasePool);
    await grants.initialize();
    await grants.grantPurchasedItem(playerId, {
      itemId: "pine_wreath",
      quantity: 1,
      sourcePurchaseId: `game-state-test-${randomUUID()}`,
      grantedAt: now.toISOString(),
      leaderboardPointsAwarded: 0,
    });

    const market = new MarketService(new WalletService());
    const inventory = new InventoryService(grants, market);
    const cottage = new CottageService(inventory, databasePool);
    await cottage.initialize();
    await cottage.setAnchor(
      playerId,
      "cottage_door_wreath",
      "pine_wreath",
      now,
    );

    const diary = new DiaryService(databasePool);
    await diary.initialize();
    const entry = await diary.createEntry(
      playerId,
      {
        title: "Persistence check",
        content: "This private entry should survive an API restart.",
        status: "saved",
      },
      now,
    );
    const wishes = new WishesService(databasePool, 60 * 60 * 1000, 5, 0);
    await wishes.initialize();
    await wishes.submit(
      playerId,
      { content: "A private test wish", visibility: "private" },
      now,
    );
    const publicWish = await wishes.submit(
      playerId,
      { content: "A hidden public test wish", visibility: "public" },
      new Date(now.getTime() + 4000),
    );
    await wishes.setPublicWishHidden(publicWish.id, true);

    const ledger = new ResourceLedgerService(databasePool);
    await ledger.initialize();
    const activities = new ActivityService(undefined, ledger, databasePool);
    await activities.initialize();
    await activities.completeActivity(
      playerId,
      "daily_greeting",
      { idempotencyKey: `game-state-${randomUUID()}` },
      now,
    );
    const progression = new ProgressionService(
      activities,
      undefined,
      undefined,
      databasePool,
    );
    await progression.initialize();
    await progression.syncPlayerActivityProgress(playerId, now);

    const reopenedGrants = new PostgresInventoryGrantSink(databasePool);
    await reopenedGrants.initialize();
    const reopenedCottage = new CottageService(
      new InventoryService(reopenedGrants, market),
      databasePool,
    );
    const reopenedDiary = new DiaryService(databasePool);
    const reopenedWishes = new WishesService(databasePool);
    const reopenedLedger = new ResourceLedgerService(databasePool);
    await Promise.all([
      reopenedCottage.initialize(),
      reopenedDiary.initialize(),
      reopenedWishes.initialize(),
      reopenedLedger.initialize(),
    ]);
    const reopenedActivities = new ActivityService(
      undefined,
      reopenedLedger,
      databasePool,
    );
    await reopenedActivities.initialize();
    const reopenedProgression = new ProgressionService(
      reopenedActivities,
      undefined,
      undefined,
      databasePool,
    );
    await reopenedProgression.initialize();

    expect(
      reopenedCottage.getConfiguration(playerId).anchors.cottage_door_wreath,
    ).toBe("pine_wreath");
    expect(reopenedDiary.listEntries(playerId)).toContainEqual(entry);
    expect(reopenedDiary.listEntries(`${playerId}-other`)).toEqual([]);
    expect(reopenedWishes.listMine(playerId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ visibility: "private" }),
        expect.objectContaining({ visibility: "public" }),
      ]),
    );
    expect(reopenedWishes.listPublicWishes()).toEqual([]);
    expect(
      reopenedActivities
        .listActivities(playerId, now)
        .activities.find((item) => item.activity.id === "daily_greeting")
        ?.totalCompletions,
    ).toBe(1);
    expect(
      (await reopenedProgression.evaluateAchievements(playerId, now)).find(
        (item) => item.achievement.id === "ach_first_spark",
      )?.unlocked,
    ).toBe(true);
  });

  it("assigns isolated private cottages and preserves concurrent slot updates", async () => {
    const databasePool = requirePool();
    const uniqueId = randomUUID();
    const now = new Date();
    const players = createPostgresPlayerRepository(databasePool);
    const owners = await Promise.all(
      ["alice", "bob"].map((name) =>
        players.getOrCreate(
          {
            authUid: `cottage-isolation-${name}-${uniqueId}`,
            collegeEmail: `cottage-isolation-${name}-${uniqueId}@example.invalid`,
          },
          now.toISOString(),
        ),
      ),
    );
    const grants = new PostgresInventoryGrantSink(databasePool);
    await grants.initialize();
    for (const owner of owners) {
      await grants.grantPurchasedItem(owner.id, {
        itemId: "pine_wreath",
        quantity: 1,
        sourcePurchaseId: `cottage-isolation-wreath-${owner.id}`,
        grantedAt: now.toISOString(),
        leaderboardPointsAwarded: 0,
      });
      await grants.grantPurchasedItem(owner.id, {
        itemId: "golden_star",
        quantity: 1,
        sourcePurchaseId: `cottage-isolation-star-${owner.id}`,
        grantedAt: now.toISOString(),
        leaderboardPointsAwarded: 0,
      });
    }

    const market = new MarketService(new WalletService());
    const inventory = new InventoryService(grants, market);
    const firstWriter = new CottageService(inventory, databasePool);
    const secondWriter = new CottageService(inventory, databasePool);
    await Promise.all([firstWriter.initialize(), secondWriter.initialize()]);
    const [alice, bob] = owners;
    if (!alice || !bob) throw new Error("Expected two cottage owners");

    await Promise.all([
      firstWriter.setAnchor(
        alice.id,
        "cottage_door_wreath",
        "pine_wreath",
        now,
      ),
      secondWriter.setAnchor(alice.id, "cottage_roof_peak", "golden_star", now),
      firstWriter.setAnchor(bob.id, "cottage_door_wreath", "pine_wreath", now),
    ]);

    const reopened = new CottageService(inventory, databasePool);
    await reopened.initialize();
    const aliceCottage = reopened.getConfiguration(alice.id);
    const bobCottage = reopened.getConfiguration(bob.id);
    expect(aliceCottage.cottageId).not.toBe(bobCottage.cottageId);
    expect(aliceCottage.visitVisibility).toBe("private");
    expect(bobCottage.visitVisibility).toBe("private");
    expect(aliceCottage.anchors.cottage_door_wreath).toBe("pine_wreath");
    expect(aliceCottage.anchors.cottage_roof_peak).toBe("golden_star");
    expect(bobCottage.anchors.cottage_roof_peak).toBeNull();
    expect(bobCottage.anchors.cottage_door_wreath).toBe("pine_wreath");
    expect(() => reopened.getVisitConfiguration(alice.id)).toThrow(
      "Cottage not found",
    );
  });
});
