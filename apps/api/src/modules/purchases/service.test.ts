import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";
import { MarketService } from "../market/service.js";
import { WalletService } from "../wallet/service.js";
import { PurchaseService } from "./service.js";

const PLAYER_WALLET = privateKeyToAccount(
  "0x0123456789012345678901234567890123456789012345678901234567890123",
);
const ATTACKER_WALLET = privateKeyToAccount(
  "0xabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd",
);
const RECIPIENT = "0x9999999999999999999999999999999999999999";
const ROUTER = "0x8888888888888888888888888888888888888888";

async function bindWallet(
  wallet: WalletService,
  playerId: string,
  account: typeof PLAYER_WALLET,
) {
  const challenge = await wallet.issueNonce(playerId, {
    address: account.address,
  });
  const sig = await account.signMessage({ message: challenge.message });
  await wallet.verifySiwe(playerId, {
    message: challenge.message,
    signature: sig,
  });
}

describe("PurchaseService — verification & idempotent fulfillment (FB-24)", () => {
  it("fails closed when purchases are disabled", async () => {
    const server = createApiServer();
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Bind failed");
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const catalogueResponse = await fetch(`${baseUrl}/v1/catalogue`);
      const catalogue = (await catalogueResponse.json()) as {
        data: { purchaseEnabled: boolean; items: { enabled: boolean }[] };
      };
      expect(catalogue.data.purchaseEnabled).toBe(false);
      expect(catalogue.data.items.every((item) => !item.enabled)).toBe(true);

      const quoteResponse = await fetch(`${baseUrl}/v1/purchase-quotes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ itemId: "pine_wreath" }),
      });
      expect(quoteResponse.status).toBe(503);
      await expect(quoteResponse.json()).resolves.toMatchObject({
        error: { code: "PURCHASES_DISABLED" },
      });

      const submitResponse = await fetch(
        `${baseUrl}/v1/purchases/submit-hash`,
        { method: "POST" },
      );
      expect(submitResponse.status).toBe(503);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((cause) => (cause ? reject(cause) : resolve())),
      );
    }
  });

  it("treats client hash hints as untrusted and fulfills idempotently after browser closure", async () => {
    const t0 = new Date("2026-11-24T12:00:00.000Z");
    const wallet = new WalletService();
    await bindWallet(wallet, "player_1", PLAYER_WALLET);
    const market = new MarketService(wallet, { recipientAddress: RECIPIENT });
    const purchases = new PurchaseService(
      market,
      undefined,
      { minConfirmations: 2, routerAddress: ROUTER },
      () => t0,
    );

    const quote = await market.createQuote(
      "player_1",
      { itemId: "pine_wreath" },
      t0,
    );

    // Client hash hint does NOT grant item or mark fulfilled
    const hinted = await purchases.submitHashHint("player_1", {
      quoteId: quote.id,
      transactionHash: `0x${"1".repeat(64)}`,
    });
    expect(hinted.status).toBe("SUBMITTED");
    expect(purchases.inventory.getOwnedItems("player_1")).toHaveLength(0);

    // Even if browser closes and another quote has no hash hint, backend watcher fulfills via on-chain reference
    const quote2 = await market.createQuote(
      "player_1",
      { itemId: "golden_star" },
      t0,
    );
    const validHash = `0x${"2".repeat(64)}`;
    const observation = {
      hash: validHash,
      chainId: 80002,
      receiptStatus: "success" as const,
      confirmations: 3,
      blockNumber: 55001,
      blockTimestamp: "2026-11-24T12:01:00.000Z",
      from: PLAYER_WALLET.address,
      to: ROUTER,
      valueWei: quote2.amountWei,
      paymentReference: quote2.paymentReference,
      eventPayer: PLAYER_WALLET.address,
      eventRecipient: RECIPIENT,
      eventAmountWei: quote2.amountWei,
    };

    const fulfilled = await purchases.processChainObservation(observation);
    expect(fulfilled?.status).toBe("FULFILLED");
    expect(fulfilled?.leaderboardPointsAwarded).toBe(0);
    expect(purchases.inventory.getOwnedItems("player_1")).toHaveLength(1);

    // Duplicate fulfillment call does not grant twice
    const replay = await purchases.processChainObservation(observation);
    expect(replay?.status).toBe("FULFILLED");
    expect(purchases.inventory.getOwnedItems("player_1")).toHaveLength(1);
  });

  it("rejects amount/time-only transfers without reference, wrong sender, wrong recipient, wrong amount, wrong chain, reverted, and expired payments", async () => {
    const t0 = new Date("2026-11-24T12:00:00.000Z");
    const wallet = new WalletService();
    await bindWallet(wallet, "player_1", PLAYER_WALLET);
    const market = new MarketService(wallet, {
      recipientAddress: RECIPIENT,
      quoteTtlMs: 60_000,
    });
    const purchases = new PurchaseService(
      market,
      undefined,
      { minConfirmations: 2, routerAddress: ROUTER },
      () => t0,
    );

    const quote = await market.createQuote(
      "player_1",
      { itemId: "pine_wreath" },
      t0,
    );

    // 1. Plain native transfer matching amount & time without paymentReference
    const amountOnly = await purchases.processChainObservation({
      hash: `0x${"a".repeat(64)}`,
      chainId: 80002,
      receiptStatus: "success",
      confirmations: 5,
      blockTimestamp: "2026-11-24T12:00:10.000Z",
      from: PLAYER_WALLET.address,
      to: RECIPIENT,
      valueWei: quote.amountWei,
    });
    expect(amountOnly).toBeNull();
    expect(purchases.listUnmatched()).toHaveLength(1);

    // 2. Wrong chain
    const wrongChain = await purchases.processChainObservation({
      hash: `0x${"b".repeat(64)}`,
      chainId: 137,
      receiptStatus: "success",
      confirmations: 5,
      from: PLAYER_WALLET.address,
      to: ROUTER,
      valueWei: quote.amountWei,
      paymentReference: quote.paymentReference,
      eventRecipient: RECIPIENT,
    });
    expect(wrongChain?.status).toBe("UNMATCHED");

    // 3. Wrong sender
    const wrongSender = await purchases.processChainObservation({
      hash: `0x${"c".repeat(64)}`,
      chainId: 80002,
      receiptStatus: "success",
      confirmations: 5,
      from: ATTACKER_WALLET.address,
      to: ROUTER,
      valueWei: quote.amountWei,
      paymentReference: quote.paymentReference,
      eventPayer: ATTACKER_WALLET.address,
      eventRecipient: RECIPIENT,
    });
    expect(wrongSender?.status).toBe("UNMATCHED");

    // 4. Wrong recipient
    const wrongRecipient = await purchases.processChainObservation({
      hash: `0x${"d".repeat(64)}`,
      chainId: 80002,
      receiptStatus: "success",
      confirmations: 5,
      from: PLAYER_WALLET.address,
      to: ROUTER,
      valueWei: quote.amountWei,
      paymentReference: quote.paymentReference,
      eventPayer: PLAYER_WALLET.address,
      eventRecipient: ATTACKER_WALLET.address,
    });
    expect(wrongRecipient?.status).toBe("UNMATCHED");

    // 5. Wrong amount
    const wrongAmount = await purchases.processChainObservation({
      hash: `0x${"e".repeat(64)}`,
      chainId: 80002,
      receiptStatus: "success",
      confirmations: 5,
      from: PLAYER_WALLET.address,
      to: ROUTER,
      valueWei: "1",
      paymentReference: quote.paymentReference,
      eventPayer: PLAYER_WALLET.address,
      eventRecipient: RECIPIENT,
      eventAmountWei: "1",
    });
    expect(wrongAmount?.status).toBe("UNMATCHED");

    // 6. Reverted receipt
    const reverted = await purchases.processChainObservation({
      hash: `0x${"f".repeat(64)}`,
      chainId: 80002,
      receiptStatus: "reverted",
      confirmations: 5,
      from: PLAYER_WALLET.address,
      to: ROUTER,
      valueWei: quote.amountWei,
      paymentReference: quote.paymentReference,
    });
    expect(reverted?.status).toBe("REVERTED");

    // 7. Expired quote
    const expired = await purchases.processChainObservation({
      hash: `0x${"9".repeat(64)}`,
      chainId: 80002,
      receiptStatus: "success",
      confirmations: 5,
      blockTimestamp: "2026-11-24T12:05:00.000Z",
      from: PLAYER_WALLET.address,
      to: ROUTER,
      valueWei: quote.amountWei,
      paymentReference: quote.paymentReference,
      eventPayer: PLAYER_WALLET.address,
      eventRecipient: RECIPIENT,
      eventAmountWei: quote.amountWei,
    });
    expect(expired?.status).toBe("EXPIRED");
    expect(purchases.inventory.getOwnedItems("player_1")).toHaveLength(0);
  });

  it("exposes admin unmatched/reconcile HTTP routes with role enforcement", async () => {
    const auth = new InMemorySessionResolver();
    auth.registerSession("tok_p", {
      playerId: "player_1",
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles: [],
    });
    auth.registerSession("tok_a", {
      playerId: "admin_1",
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles: ["admin"],
    });

    const wallet = new WalletService();
    await bindWallet(wallet, "player_1", PLAYER_WALLET);
    const market = new MarketService(wallet, { recipientAddress: RECIPIENT });
    const purchases = new PurchaseService(market);
    const server = createApiServer({
      auth,
      wallet,
      market,
      purchases,
      optionalFeatures: { purchases: true },
    });

    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Bind failed");
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const quote = await market.createQuote("player_1", {
        itemId: "pine_wreath",
      });
      await fetch(`${baseUrl}/v1/purchases/submit-hash`, {
        method: "POST",
        headers: {
          authorization: "Bearer tok_p",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          quoteId: quote.id,
          transactionHash: `0x${"1".repeat(64)}`,
        }),
      });

      const forbidden = await fetch(`${baseUrl}/v1/admin/purchases/unmatched`, {
        headers: { authorization: "Bearer tok_p" },
      });
      expect(forbidden.status).toBe(403);

      const allowed = await fetch(`${baseUrl}/v1/admin/purchases/unmatched`, {
        headers: { authorization: "Bearer tok_a" },
      });
      expect(allowed.status).toBe(200);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
    }
  });
});
