import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodeFunctionData } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";
import { MarketService } from "../market/service.js";
import { PAYMENT_ROUTER_ABI } from "../purchases/abi.js";
import { WalletService } from "./service.js";

const PLAYER_ACCOUNT = privateKeyToAccount(
  "0x0123456789012345678901234567890123456789012345678901234567890123",
);
const EVENT_RECIPIENT = "0x9999999999999999999999999999999999999999";
const PAYMENT_ROUTER = "0x8888888888888888888888888888888888888888";

describe("server-approved sponsored purchase intents", () => {
  const auth = new InMemorySessionResolver();
  auth.registerSession("eligible_player", {
    playerId: "player_sponsored",
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [],
  });

  const wallet = new WalletService();
  const market = new MarketService(wallet, {
    recipientAddress: EVENT_RECIPIENT,
  });
  const server = createApiServer({
    auth,
    wallet,
    market,
    paymentRouterAddress: PAYMENT_ROUTER,
    optionalFeatures: { purchases: true, sponsoredGas: true },
  });
  let baseUrl = "";
  let quoteId = "";
  let paymentReference = "";
  let amountWei = "";

  beforeAll(async () => {
    const challenge = await wallet.issueNonce("player_sponsored", {
      address: PLAYER_ACCOUNT.address,
    });
    const signature = await PLAYER_ACCOUNT.signMessage({
      message: challenge.message,
    });
    await wallet.verifySiwe("player_sponsored", {
      message: challenge.message,
      signature,
    });
    const quote = await market.createQuote("player_sponsored", {
      itemId: "pine_wreath",
    });
    quoteId = quote.id;
    paymentReference = quote.paymentReference;
    amountWei = quote.amountWei;

    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Failed to bind test server");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(
    async () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );

  it("returns only quote-derived Polygon Amoy router call data", async () => {
    const response = await fetch(`${baseUrl}/v1/wallet/sponsored-purchase`, {
      method: "POST",
      headers: {
        authorization: "Bearer eligible_player",
        "content-type": "application/json",
      },
      body: JSON.stringify({ quoteId }),
    });
    expect(response.status).toBe(200);
    const intent = (await response.json()).data as {
      purpose: string;
      quoteId: string;
      walletAddress: string;
      to: string;
      data: `0x${string}`;
      valueWei: string;
      chainId: number;
      expiresAt: string;
    };
    expect(intent).toMatchObject({
      purpose: "purchase_quote",
      quoteId,
      walletAddress: PLAYER_ACCOUNT.address,
      to: PAYMENT_ROUTER,
      valueWei: amountWei,
      chainId: 80002,
    });
    expect(
      decodeFunctionData({ abi: PAYMENT_ROUTER_ABI, data: intent.data }),
    ).toMatchObject({
      functionName: "payForQuote",
      args: [paymentReference],
    });
    expect(intent.expiresAt).toEqual(expect.any(String));
  });

  it("rejects client-provided transaction overrides and remains disabled by default", async () => {
    const override = await fetch(`${baseUrl}/v1/wallet/sponsored-purchase`, {
      method: "POST",
      headers: {
        authorization: "Bearer eligible_player",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        quoteId,
        to: "0x1111111111111111111111111111111111111111",
        valueWei: "1",
      }),
    });
    expect(override.status).toBe(400);

    const disabled = createApiServer();
    await new Promise<void>((resolve) => disabled.listen(0, resolve));
    const address = disabled.address();
    if (!address || typeof address === "string")
      throw new Error("Failed to bind disabled server");
    try {
      const response = await fetch(
        `http://127.0.0.1:${address.port}/v1/wallet/sponsored-purchase`,
        { method: "POST" },
      );
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "SPONSORED_PURCHASE_DISABLED" },
      });
    } finally {
      await new Promise<void>((resolve, reject) =>
        disabled.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
