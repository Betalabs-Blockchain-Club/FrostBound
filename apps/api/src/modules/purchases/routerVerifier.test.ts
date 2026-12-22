import { describe, expect, it } from "vitest";
import {
  verifyPaymentRouterDeployment,
  type PaymentRouterReader,
} from "./routerVerifier.js";

const ROUTER = "0x8888888888888888888888888888888888888888";
const TREASURY = "0x9999999999999999999999999999999999999999";
const OTHER = "0x1111111111111111111111111111111111111111";

function mockReader(
  overrides: Partial<PaymentRouterReader> = {},
): PaymentRouterReader {
  return {
    getChainId: async () => 80002,
    getBytecode: async () => "0x6080604052",
    readTreasuryRecipient: async () => TREASURY,
    ...overrides,
  };
}

describe("verifyPaymentRouterDeployment (FB-24)", () => {
  it("accepts a deployed Polygon Amoy router matching the approved treasury", async () => {
    const result = await verifyPaymentRouterDeployment(
      mockReader(),
      ROUTER,
      TREASURY,
    );
    expect(result.chainId).toBe(80002);
    expect(result.routerAddress).toBe(ROUTER);
    expect(result.treasuryRecipient).toBe(TREASURY);
  });

  it("rejects wrong chain ID, missing bytecode, and mismatched treasury", async () => {
    await expect(
      verifyPaymentRouterDeployment(
        mockReader({ getChainId: async () => 137 }),
        ROUTER,
        TREASURY,
      ),
    ).rejects.toThrow(/80002/);

    await expect(
      verifyPaymentRouterDeployment(
        mockReader({ getBytecode: async () => "0x" }),
        ROUTER,
        TREASURY,
      ),
    ).rejects.toThrow(/No contract bytecode/);

    await expect(
      verifyPaymentRouterDeployment(
        mockReader({ readTreasuryRecipient: async () => OTHER }),
        ROUTER,
        TREASURY,
      ),
    ).rejects.toThrow(/does not match approved EVENT_WALLET_ADDRESS/);
  });
});
