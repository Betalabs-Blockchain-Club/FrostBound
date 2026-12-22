import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import {
  loadDistributionConfigFromEnv,
  ViemAmoyProtectedSigner,
} from "./signer.js";
import { JsonFileAllocationStore } from "./store.js";

const TEST_KEY =
  "0x0123456789012345678901234567890123456789012345678901234567890123" as const;
const TEST_ADDRESS = privateKeyToAccount(TEST_KEY).address;
const OTHER_ADDRESS = "0x9999999999999999999999999999999999999999";

describe("distribution signer & production config guards (FB-22)", () => {
  it("stays disabled by default and fails closed without organizer approval & caps", () => {
    expect(
      loadDistributionConfigFromEnv({ DISTRIBUTION_WORKER_ENABLED: "false" }),
    ).toBeNull();

    expect(() =>
      loadDistributionConfigFromEnv({
        DISTRIBUTION_WORKER_ENABLED: "true",
        DISTRIBUTION_ORGANIZER_APPROVED: "false",
      }),
    ).toThrow(/DISTRIBUTION_ORGANIZER_APPROVED/);

    expect(() =>
      loadDistributionConfigFromEnv({
        DISTRIBUTION_WORKER_ENABLED: "true",
        DISTRIBUTION_ORGANIZER_APPROVED: "true",
        EVENT_WALLET_ADDRESS: TEST_ADDRESS,
        DISTRIBUTION_PARTICIPANT_CAP: "0",
        DISTRIBUTION_GLOBAL_CAP_WEI: "10000000000000000",
      }),
    ).toThrow(/DISTRIBUTION_PARTICIPANT_CAP/);
  });

  it("rejects raw inline private keys and mismatched event wallet addresses", () => {
    expect(() =>
      loadDistributionConfigFromEnv({
        DISTRIBUTION_WORKER_ENABLED: "true",
        DISTRIBUTION_ORGANIZER_APPROVED: "true",
        EVENT_WALLET_ADDRESS: TEST_ADDRESS,
        DISTRIBUTION_PARTICIPANT_CAP: "10",
        DISTRIBUTION_GLOBAL_CAP_WEI: "10000000000000000",
        POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "https://rpc-amoy.example",
        EVENT_WALLET_SIGNER_SECRET_REF: TEST_KEY,
      }),
    ).toThrow(/raw keys are rejected/);

    expect(
      () =>
        new ViemAmoyProtectedSigner({
          rpcUrl: "https://rpc-amoy.example",
          privateKeyHex: TEST_KEY,
          expectedEventWalletAddress: OTHER_ADDRESS,
        }),
    ).toThrow(/does not match approved EVENT_WALLET_ADDRESS/);
  });

  it("loads a verified signer via env: secret reference", () => {
    const loaded = loadDistributionConfigFromEnv({
      DISTRIBUTION_WORKER_ENABLED: "true",
      DISTRIBUTION_ORGANIZER_APPROVED: "true",
      EVENT_WALLET_ADDRESS: TEST_ADDRESS,
      DISTRIBUTION_PARTICIPANT_CAP: "10",
      STARTER_ALLOCATION_WEI: "1000000000000000",
      DISTRIBUTION_GLOBAL_CAP_WEI: "10000000000000000",
      DISTRIBUTION_MIN_GAS_RESERVE_WEI: "5000000000000000",
      POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "https://rpc-amoy.example",
      EVENT_WALLET_SIGNER_SECRET_REF: "env:FB_TEST_SIGNER_KEY",
      FB_TEST_SIGNER_KEY: TEST_KEY,
    });

    expect(loaded).not.toBeNull();
    expect(loaded!.signer.getEventWalletAddress()).toBe(TEST_ADDRESS);
    expect(loaded!.policy.chainId).toBe(80002);
  });

  it("persists allocation queue state atomically across restarts", () => {
    const dir = mkdtempSync(join(tmpdir(), "fb-alloc-"));
    try {
      const storePath = join(dir, "alloc.json");
      const store1 = new JsonFileAllocationStore(storePath);
      store1.setPaused(true);
      store1.setNextNonce(7);
      store1.enqueue("alloc_1");

      const store2 = new JsonFileAllocationStore(storePath);
      expect(store2.isPaused()).toBe(true);
      expect(store2.getNextNonce()).toBe(7);
      expect(store2.peekQueue()).toEqual(["alloc_1"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
