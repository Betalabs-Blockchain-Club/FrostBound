import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";

const TEST_ACCOUNT = privateKeyToAccount(
  "0x0123456789012345678901234567890123456789012345678901234567890123",
);

describe("Wallet & SIWE HTTP routes (FB-21)", () => {
  const auth = new InMemorySessionResolver();
  auth.registerSession("tok_wallet_1", {
    playerId: "player_wallet_1",
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [],
  });

  const server = createApiServer({ auth });
  let baseUrl = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Failed to bind test server");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(
    async () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );

  it("completes SIWE nonce + verify + status flow over HTTP", async () => {
    const initial = await fetch(`${baseUrl}/v1/wallet/status`, {
      headers: { authorization: "Bearer tok_wallet_1" },
    });
    expect(initial.status).toBe(200);
    const initBody = (await initial.json()) as {
      data: { verified: boolean; optionalForCoreGame: boolean };
    };
    expect(initBody.data.verified).toBe(false);
    expect(initBody.data.optionalForCoreGame).toBe(true);

    const nonceRes = await fetch(`${baseUrl}/v1/wallet/siwe/nonce`, {
      method: "POST",
      headers: {
        authorization: "Bearer tok_wallet_1",
        "content-type": "application/json",
      },
      body: JSON.stringify({ address: TEST_ACCOUNT.address }),
    });
    expect(nonceRes.status).toBe(201);
    const nonceBody = (await nonceRes.json()) as { data: { message: string } };

    const signature = await TEST_ACCOUNT.signMessage({
      message: nonceBody.data.message,
    });

    const verifyRes = await fetch(`${baseUrl}/v1/wallet/siwe/verify`, {
      method: "POST",
      headers: {
        authorization: "Bearer tok_wallet_1",
        "content-type": "application/json",
      },
      body: JSON.stringify({ message: nonceBody.data.message, signature }),
    });
    expect(verifyRes.status).toBe(200);
    const verifyBody = (await verifyRes.json()) as {
      data: { verified: boolean; address: string; chainId: number };
    };
    expect(verifyBody.data.verified).toBe(true);
    expect(verifyBody.data.address).toBe(TEST_ACCOUNT.address);
    expect(verifyBody.data.chainId).toBe(80002);
  });
});
