import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { WalletService } from "./service.js";

const TEST_ACCOUNT_A = privateKeyToAccount(
  "0x0123456789012345678901234567890123456789012345678901234567890123",
);
const TEST_ACCOUNT_B = privateKeyToAccount(
  "0xabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd",
);

describe("WalletService — SIWE verification & wallet binding (FB-21)", () => {
  it("issues a single-use nonce, verifies a valid Polygon Amoy SIWE signature, and binds the wallet", async () => {
    const service = new WalletService({ appOrigin: "http://localhost:5173" });
    const now = new Date("2026-11-24T12:00:00.000Z");

    const challenge = await service.issueNonce(
      "player_1",
      { address: TEST_ACCOUNT_A.address },
      now,
    );
    expect(challenge.chainId).toBe(80002);
    expect(challenge.domain).toBe("localhost:5173");

    const signature = await TEST_ACCOUNT_A.signMessage({
      message: challenge.message,
    });
    const status = await service.verifySiwe(
      "player_1",
      { message: challenge.message, signature },
      now,
    );

    expect(status.verified).toBe(true);
    expect(status.address).toBe(TEST_ACCOUNT_A.address);
    expect(status.chainId).toBe(80002);
    expect(status.optionalForCoreGame).toBe(true);

    // Replay of the exact same SIWE message/signature is rejected
    await expect(
      service.verifySiwe(
        "player_1",
        { message: challenge.message, signature },
        now,
      ),
    ).rejects.toMatchObject({ status: 409, code: "SIWE_NONCE_REPLAYED" });
  });

  it("rejects expired nonces, wrong domain, and wrong chainId", async () => {
    const service = new WalletService({
      appOrigin: "http://localhost:5173",
      nonceTtlMs: 60_000,
    });
    const issuedAt = new Date("2026-11-24T12:00:00.000Z");
    const challenge = await service.issueNonce(
      "player_1",
      { address: TEST_ACCOUNT_A.address },
      issuedAt,
    );
    const sig = await TEST_ACCOUNT_A.signMessage({
      message: challenge.message,
    });

    await expect(
      service.verifySiwe(
        "player_1",
        { message: challenge.message, signature: sig },
        new Date("2026-11-24T12:02:00.000Z"),
      ),
    ).rejects.toMatchObject({ status: 401, code: "SIWE_NONCE_EXPIRED" });

    const c2 = await service.issueNonce(
      "player_1",
      { address: TEST_ACCOUNT_A.address },
      issuedAt,
    );
    const wrongDomainMsg = createSiweMessage({
      address: TEST_ACCOUNT_A.address,
      chainId: 80002,
      domain: "evil.example.com",
      nonce: c2.nonce,
      uri: "http://localhost:5173",
      version: "1",
    });
    const wrongDomainSig = await TEST_ACCOUNT_A.signMessage({
      message: wrongDomainMsg,
    });
    await expect(
      service.verifySiwe(
        "player_1",
        { message: wrongDomainMsg, signature: wrongDomainSig },
        issuedAt,
      ),
    ).rejects.toMatchObject({ status: 400, code: "WRONG_DOMAIN" });

    const wrongChainMsg = createSiweMessage({
      address: TEST_ACCOUNT_A.address,
      chainId: 1,
      domain: "localhost:5173",
      nonce: c2.nonce,
      uri: "http://localhost:5173",
      version: "1",
    });
    const wrongChainSig = await TEST_ACCOUNT_A.signMessage({
      message: wrongChainMsg,
    });
    await expect(
      service.verifySiwe(
        "player_1",
        { message: wrongChainMsg, signature: wrongChainSig },
        issuedAt,
      ),
    ).rejects.toMatchObject({ status: 400, code: "WRONG_CHAIN" });
  });

  it("enforces one-wallet-per-player and rejects cross-account wallet linking", async () => {
    const service = new WalletService({ appOrigin: "http://localhost:5173" });
    const now = new Date("2026-11-24T12:00:00.000Z");

    const c1 = await service.issueNonce(
      "player_1",
      { address: TEST_ACCOUNT_A.address },
      now,
    );
    const s1 = await TEST_ACCOUNT_A.signMessage({ message: c1.message });
    await service.verifySiwe(
      "player_1",
      { message: c1.message, signature: s1 },
      now,
    );

    await expect(
      service.issueNonce("player_2", { address: TEST_ACCOUNT_A.address }, now),
    ).rejects.toThrow(/already verified/);

    // Player 1 cannot silently bind a second different wallet
    const c2 = await service.issueNonce(
      "player_1",
      { address: TEST_ACCOUNT_B.address },
      now,
    );
    const s2 = await TEST_ACCOUNT_B.signMessage({ message: c2.message });
    await expect(
      service.verifySiwe(
        "player_1",
        { message: c2.message, signature: s2 },
        now,
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: "WALLET_CHANGE_REQUIRES_RECOVERY",
    });
  });
});
