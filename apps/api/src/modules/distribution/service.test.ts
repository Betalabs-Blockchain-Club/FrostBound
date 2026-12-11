import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import {
  PROPOSED_STARTER_ALLOCATION_WEI,
  validateAllocationConfig,
} from "@frostbound/contracts";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";
import { WalletService } from "../wallet/service.js";
import { AllocationService } from "./service.js";
import { MockProtectedSigner } from "./signer.js";
import { JsonFileAllocationStore } from "./store.js";
import { DistributionWorker } from "./worker.js";

const ACCOUNT_1 = privateKeyToAccount(
  "0x0123456789012345678901234567890123456789012345678901234567890123",
);
const ACCOUNT_2 = privateKeyToAccount(
  "0xabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd",
);

async function bindWallet(
  wallet: WalletService,
  playerId: string,
  account: typeof ACCOUNT_1,
) {
  const challenge = await wallet.issueNonce(playerId, {
    address: account.address,
  });
  const signature = await account.signMessage({ message: challenge.message });
  await wallet.verifySiwe(playerId, { message: challenge.message, signature });
}

describe("AllocationService & DistributionWorker (FB-22)", () => {
  it("fails closed at the HTTP boundary while distribution is disabled", async () => {
    const server = createApiServer();
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Bind failed");

    try {
      const response = await fetch(
        `http://127.0.0.1:${addr.port}/v1/wallet/claim`,
        { method: "POST" },
      );
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "DISTRIBUTION_DISABLED" },
      });
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((cause) => (cause ? reject(cause) : resolve())),
      );
    }
  });

  it("keeps proposed 0.001 POL allocation disabled until organizer approval", async () => {
    const wallet = new WalletService();
    await bindWallet(wallet, "player_1", ACCOUNT_1);

    const badConfig = validateAllocationConfig({
      workerEnabled: true,
      organizerApproved: false,
      paused: false,
      allocationWei: PROPOSED_STARTER_ALLOCATION_WEI,
      participantCap: 100,
      globalAllocationCapWei: "100000000000000000",
      eventWalletAddress: "0x9999999999999999999999999999999999999999",
      chainId: 80002,
      note: "Unapproved",
    });
    expect(badConfig.valid).toBe(false);

    const allocation = new AllocationService(wallet, new MockProtectedSigner());
    expect(allocation.getClaimStatus("player_1").canClaim).toBe(false);
    await expect(allocation.requestClaim("player_1")).rejects.toMatchObject({
      status: 503,
      code: "DISTRIBUTION_DISABLED",
    });
  });

  it("requires verified wallet and makes parallel claim requests idempotent", async () => {
    const wallet = new WalletService();
    const signer = new MockProtectedSigner();
    const allocation = new AllocationService(wallet, signer, undefined, {
      workerEnabled: true,
      organizerApproved: true,
      participantCap: 10,
      globalAllocationCapWei: "10000000000000000",
    });

    await expect(allocation.requestClaim("unverified_p")).rejects.toMatchObject(
      {
        status: 403,
        code: "WALLET_NOT_VERIFIED",
      },
    );

    await bindWallet(wallet, "player_1", ACCOUNT_1);

    const [c1, c2, c3] = await Promise.all([
      allocation.requestClaim("player_1"),
      allocation.requestClaim("player_1"),
      allocation.requestClaim("player_1"),
    ]);

    expect(c1.operationId).toBe(c2.operationId);
    expect(c2.operationId).toBe(c3.operationId);

    const processed = await allocation.worker.drainQueue();
    expect(processed).toHaveLength(1);
    expect(processed[0]?.status).toBe("CONFIRMED");
    expect(signer.broadcasted).toHaveLength(1);
    expect(signer.broadcasted[0]?.nonce).toBe(0);
  });

  it("survives worker restarts and reconciles ambiguous timeouts without duplicate transfers", async () => {
    const dir = mkdtempSync(join(tmpdir(), "fb-alloc-"));
    const storePath = join(dir, "alloc-store.json");
    try {
      const wallet = new WalletService();
      await bindWallet(wallet, "player_1", ACCOUNT_1);
      await bindWallet(wallet, "player_2", ACCOUNT_2);

      const signer = new MockProtectedSigner();
      signer.failNextBroadcastWithAmbiguousTimeout = true;
      signer.broadcastOnTimeoutAnyway = true;

      const store1 = new JsonFileAllocationStore(storePath);
      const service1 = new AllocationService(wallet, signer, store1, {
        workerEnabled: true,
        organizerApproved: true,
        participantCap: 10,
        globalAllocationCapWei: "10000000000000000",
      });

      const claim1 = await service1.requestClaim("player_1");
      const firstRun = await service1.worker.drainQueue();
      expect(firstRun[0]?.status).toBe("RECONCILIATION_REQUIRED");
      expect(signer.broadcasted).toHaveLength(1);

      // Simulate process restart with a fresh store & worker reading persisted disk state
      const store2 = new JsonFileAllocationStore(storePath);
      const worker2 = new DistributionWorker(store2, signer);
      const reconciled = await worker2.reconcileOperation(claim1.operationId);
      expect(reconciled.status).toBe("CONFIRMED");
      // Critical: reconciliation found the existing tx by nonce and did NOT send a second transfer
      expect(signer.broadcasted).toHaveLength(1);

      // Next player gets serialized nonce 1
      const service2 = new AllocationService(wallet, signer, store2, {
        workerEnabled: true,
        organizerApproved: true,
        participantCap: 10,
        globalAllocationCapWei: "10000000000000000",
      });
      await service2.requestClaim("player_2");
      const secondRun = await service2.worker.drainQueue();
      expect(secondRun[0]?.status).toBe("CONFIRMED");
      expect(secondRun[0]?.signerNonce).toBe(1);
      expect(signer.broadcasted).toHaveLength(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("enforces global cap, admin pause switch, and role-based HTTP access", async () => {
    const wallet = new WalletService();
    await bindWallet(wallet, "player_1", ACCOUNT_1);
    await bindWallet(wallet, "player_2", ACCOUNT_2);

    const signer = new MockProtectedSigner();
    const distribution = new AllocationService(wallet, signer, undefined, {
      workerEnabled: true,
      organizerApproved: true,
      participantCap: 5,
      globalAllocationCapWei: PROPOSED_STARTER_ALLOCATION_WEI,
    });

    const auth = new InMemorySessionResolver();
    auth.registerSession("tok_player", {
      playerId: "player_1",
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles: [],
    });
    auth.registerSession("tok_admin", {
      playerId: "admin_1",
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles: ["admin"],
    });

    const server = createApiServer({
      auth,
      wallet,
      distribution,
      optionalFeatures: { distribution: true },
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Bind failed");
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // Normal player cannot pause distributions
      const forbiddenPause = await fetch(
        `${baseUrl}/v1/admin/distributions/pause`,
        {
          method: "POST",
          headers: {
            authorization: "Bearer tok_player",
            "content-type": "application/json",
          },
          body: JSON.stringify({ paused: true, reason: "Unauthorized try" }),
        },
      );
      expect(forbiddenPause.status).toBe(403);

      // Admin pauses distribution
      const adminPause = await fetch(
        `${baseUrl}/v1/admin/distributions/pause`,
        {
          method: "POST",
          headers: {
            authorization: "Bearer tok_admin",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            paused: true,
            reason: "Checking gas balance",
          }),
        },
      );
      expect(adminPause.status).toBe(200);

      const pausedClaim = await fetch(`${baseUrl}/v1/wallet/claim`, {
        method: "POST",
        headers: { authorization: "Bearer tok_player" },
      });
      expect(pausedClaim.status).toBe(503);

      // Admin resumes
      await fetch(`${baseUrl}/v1/admin/distributions/pause`, {
        method: "POST",
        headers: {
          authorization: "Bearer tok_admin",
          "content-type": "application/json",
        },
        body: JSON.stringify({ paused: false, reason: "Resumed" }),
      });

      const okClaim = await fetch(`${baseUrl}/v1/wallet/claim`, {
        method: "POST",
        headers: { authorization: "Bearer tok_player" },
      });
      expect(okClaim.status).toBe(201);

      // Second player exceeds global cap of 1 * 0.001 POL
      await expect(distribution.requestClaim("player_2")).rejects.toMatchObject(
        {
          status: 409,
          code: "GLOBAL_FUNDING_CAP_REACHED",
        },
      );
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
    }
  });
});
