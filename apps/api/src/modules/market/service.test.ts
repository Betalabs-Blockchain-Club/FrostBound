import { playMoneyToWei } from "@frostbound/contracts";
import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { WalletService } from "../wallet/service.js";
import { MarketService } from "./service.js";

const TEST_ACCOUNT = privateKeyToAccount(
  "0x0123456789012345678901234567890123456789012345678901234567890123",
);
const RECIPIENT = "0x9999999999999999999999999999999999999999";

async function bindWallet(wallet: WalletService, playerId: string) {
  const challenge = await wallet.issueNonce(playerId, {
    address: TEST_ACCOUNT.address,
  });
  const sig = await TEST_ACCOUNT.signMessage({ message: challenge.message });
  await wallet.verifySiwe(playerId, {
    message: challenge.message,
    signature: sig,
  });
}

describe("MarketService — catalogue, pricing, and purchase quotes (FB-23)", () => {
  it("exposes server-authoritative catalogue with integer wei prices and 0 leaderboard points", () => {
    const wallet = new WalletService();
    const market = new MarketService(wallet, { recipientAddress: RECIPIENT });
    const catalogue = market.listCatalogue();

    expect(catalogue.playMoneyRateWei).toBe("5000000000000000");
    expect(catalogue.items.length).toBeGreaterThanOrEqual(6);
    const seenIds = new Set<string>();
    for (const item of catalogue.items) {
      expect(seenIds.has(item.id)).toBe(false);
      seenIds.add(item.id);
      expect(item.leaderboardPoints).toBe(0);
      expect(/^\d+$/.test(item.priceWei)).toBe(true);
      expect(item.priceWei).toBe(playMoneyToWei(item.playMoneyPrice));
    }
  });

  it("issues bound quotes with opaque reference and rejects client amount/recipient tampering", async () => {
    const wallet = new WalletService();
    const market = new MarketService(wallet, {
      recipientAddress: RECIPIENT,
      quoteTtlMs: 60_000,
    });

    await expect(
      market.createQuote("player_1", { itemId: "pine_wreath" }),
    ).rejects.toThrow(/Verify a Polygon Amoy wallet/);

    await bindWallet(wallet, "player_1");

    await expect(
      market.createQuote("player_1", {
        itemId: "pine_wreath",
        amountWei: "1",
      }),
    ).rejects.toThrow(/server-authoritative/);

    const t0 = new Date("2026-11-24T12:00:00.000Z");
    const quote = await market.createQuote(
      "player_1",
      { itemId: "pine_wreath" },
      t0,
    );

    expect(quote.playerId).toBe("player_1");
    expect(quote.walletAddress).toBe(TEST_ACCOUNT.address);
    expect(quote.recipientAddress).toBe(RECIPIENT);
    expect(quote.amountWei).toBe("15000000000000000");
    expect(quote.chainId).toBe(80002);
    expect(/^0x[0-9a-f]{64}$/.test(quote.paymentReference)).toBe(true);
    expect(quote.paymentReference).not.toContain("player_1");

    // Another player cannot read this quote
    await expect(
      market.getQuoteForPlayer("player_2", quote.id, t0),
    ).rejects.toThrow(/Cannot access another player/);

    // Quote transitions to expired past TTL
    const expired = await market.getQuoteForPlayer(
      "player_1",
      quote.id,
      new Date("2026-11-24T12:02:00.000Z"),
    );
    expect(expired.status).toBe("expired");
  });
});
