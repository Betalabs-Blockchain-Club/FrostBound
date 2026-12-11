import { describe, expect, it } from "vitest";
import { encodeFunctionData, parseAbi } from "viem";
import {
  assertApprovedSponsoredPurchase,
  chooseWalletProvisioningAction,
  formatPolBalance,
} from "./embeddedWalletPolicy.js";

const walletAddress = "0x1111111111111111111111111111111111111111";
const routerAddress = "0x2222222222222222222222222222222222222222";
const paymentReference = `0x${"a".repeat(64)}` as const;
const paymentRouterAbi = parseAbi([
  "function payForQuote(bytes32 purchaseReference) payable",
]);
const quote = {
  id: "quote_1",
  walletAddress,
  amountWei: "5000000000000000",
  paymentReference,
  expiresAt: "2030-01-01T00:00:00.000Z",
};
const intent = {
  purpose: "purchase_quote",
  quoteId: quote.id,
  walletAddress,
  to: routerAddress,
  data: encodeFunctionData({
    abi: paymentRouterAbi,
    functionName: "payForQuote",
    args: [paymentReference],
  }),
  valueWei: quote.amountWei,
  chainId: 80002,
  expiresAt: quote.expiresAt,
};

describe("embedded wallet provisioning policy", () => {
  it("reuses a verified binding and never creates a second wallet", () => {
    expect(
      chooseWalletProvisioningAction({
        verifiedAddress: walletAddress,
        embeddedAddress: null,
        linkedAddress: null,
        hasLinkedWallet: false,
      }),
    ).toEqual({ kind: "reuse-bound", address: walletAddress });
  });

  it("reuses a linked wallet or waits instead of duplicating an unconnected one", () => {
    expect(
      chooseWalletProvisioningAction({
        verifiedAddress: null,
        embeddedAddress: walletAddress,
        linkedAddress: null,
        hasLinkedWallet: true,
      }),
    ).toMatchObject({ kind: "bind-existing", source: "embedded" });
    expect(
      chooseWalletProvisioningAction({
        verifiedAddress: null,
        embeddedAddress: null,
        linkedAddress: null,
        hasLinkedWallet: true,
      }),
    ).toEqual({ kind: "wait-for-existing" });
  });

  it("creates only when there is no verified or linked wallet", () => {
    expect(
      chooseWalletProvisioningAction({
        verifiedAddress: null,
        embeddedAddress: null,
        linkedAddress: null,
        hasLinkedWallet: false,
      }),
    ).toEqual({ kind: "create" });
  });
});

describe("sponsored purchase intent validation", () => {
  it("accepts only a live server intent matching the selected quote and wallet", () => {
    expect(() =>
      assertApprovedSponsoredPurchase({
        intent,
        quote,
        walletAddress,
        routerAddress,
        now: Date.parse("2029-01-01T00:00:00.000Z"),
      }),
    ).not.toThrow();
  });

  it.each([
    ["wallet", { walletAddress: routerAddress }],
    ["router", { to: walletAddress }],
    ["amount", { valueWei: "1" }],
    ["chain", { chainId: 137 }],
    ["call data", { data: "0x1234" as `0x${string}` }],
    ["expiry", { expiresAt: "2020-01-01T00:00:00.000Z" }],
  ])("rejects altered %s", (_field, override) => {
    expect(() =>
      assertApprovedSponsoredPurchase({
        intent: { ...intent, ...override },
        quote,
        walletAddress,
        routerAddress,
        now: Date.parse("2029-01-01T00:00:00.000Z"),
      }),
    ).toThrow();
  });
});

describe("native POL display formatting", () => {
  it("avoids floating-point rounding in balance display", () => {
    expect(formatPolBalance(1234567890123456789n)).toBe("1.2345");
    expect(formatPolBalance(2n * 10n ** 18n)).toBe("2");
  });
});
