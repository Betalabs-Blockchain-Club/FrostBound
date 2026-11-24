import { describe, expect, it } from "vitest";
import {
  isValidEvmAddress,
  validateSiweNonceRequest,
  validateSiweVerifyRequest,
} from "./wallet.js";

describe("wallet & SIWE contracts (FB-21)", () => {
  it("validates EVM addresses and rejects private key / seed phrase payloads", () => {
    expect(
      isValidEvmAddress("0x1111111111111111111111111111111111111111"),
    ).toBe(true);
    expect(isValidEvmAddress("0x123")).toBe(false);

    expect(
      validateSiweNonceRequest({
        address: "0x1111111111111111111111111111111111111111",
      }).valid,
    ).toBe(true);

    expect(
      validateSiweNonceRequest({
        address: "0x1111111111111111111111111111111111111111",
        privateKey: "0xdeadbeef",
      }).valid,
    ).toBe(false);

    expect(
      validateSiweVerifyRequest({
        message: "example.com wants you to sign in",
        signature: `0x${"a".repeat(130)}`,
        seedPhrase: "test",
      }).valid,
    ).toBe(false);
  });
});
