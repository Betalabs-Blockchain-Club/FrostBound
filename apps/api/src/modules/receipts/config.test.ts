import { describe, expect, it } from "vitest";
import { describeError } from "./tracker.js";
import { publisherOptions, receiptsFromEnv } from "./config.js";

describe("receipt settings", () => {
  it("waits five blocks by default and reads nothing while off", () => {
    const setup = receiptsFromEnv({}, undefined);
    expect(setup.minConfirmations).toBe(5);
    expect(setup.tracker).toBeUndefined();
    expect(setup.recorder).toBeUndefined();
    expect(setup.publishing).toBeUndefined();
  });

  it("takes its own setting and rejects nonsense", () => {
    expect(
      receiptsFromEnv({ PURCHASE_RECEIPT_CONFIRMATIONS: "12" }, undefined)
        .minConfirmations,
    ).toBe(12);
    expect(() =>
      receiptsFromEnv({ PURCHASE_RECEIPT_CONFIRMATIONS: "0" }, undefined),
    ).toThrow("PURCHASE_RECEIPT_CONFIRMATIONS");
  });

  it("refuses to run on any other chain", () => {
    expect(() =>
      receiptsFromEnv({ POLYGON_AMOY_CHAIN_ID: "137" }, undefined),
    ).toThrow("Amoy");
  });

  it("needs a database and the pseudonym secret once switched on", () => {
    expect(() =>
      receiptsFromEnv({ PURCHASE_RECEIPTS_ENABLED: "true" }, undefined),
    ).toThrow(/a database, RECORD_PSEUDONYM_SECRET/);
  });

  const base = {
    PURCHASE_RECEIPTS_ENABLED: "true",
    RECORD_PSEUDONYM_SECRET: "test-only-secret-0123456789abcdef",
    POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "http://127.0.0.1:1",
  };
  // Hardhat's published development key: worthless, and never a real one.
  const DEV_KEY = `0x${"ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"}`;

  it("has no publisher unless it is switched on", () => {
    const setup = receiptsFromEnv(base, {} as never);
    expect(setup.recorder).toBeDefined();
    expect(setup.tracker).toBeDefined();
    expect(setup.publishing).toBeDefined();
    expect(setup.publisher).toBeUndefined();
    // A key lying around does nothing while the switch is off.
    expect(
      receiptsFromEnv(
        { ...base, RECEIPT_PUBLISHER_SIGNER_SECRET_REF: DEV_KEY },
        {} as never,
      ).publisher,
    ).toBeUndefined();
  });

  it("builds the publisher from a key reference, never echoing the key", () => {
    const setup = receiptsFromEnv(
      {
        ...base,
        PURCHASE_RECEIPT_PUBLISHER_ENABLED: "true",
        RECEIPT_PUBLISHER_SIGNER_SECRET_REF: "env:PUBLISHER_KEY",
        PUBLISHER_KEY: DEV_KEY,
      },
      {} as never,
    );
    expect(setup.publisher?.address).toBe(
      "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266",
    );
    expect(JSON.stringify(setup.publisher?.status())).not.toContain(
      DEV_KEY.slice(2),
    );
    const bad = () =>
      receiptsFromEnv(
        {
          ...base,
          PURCHASE_RECEIPT_PUBLISHER_ENABLED: "true",
          RECEIPT_PUBLISHER_SIGNER_SECRET_REF: "0xnot-a-key-SECRETVALUE",
        },
        {} as never,
      );
    expect(bad).toThrow(/0x followed by 64 hex/);
    expect(bad).not.toThrow(/SECRETVALUE/);
  });

  it("refuses a publisher without a key or without an RPC", () => {
    expect(() =>
      receiptsFromEnv(
        { ...base, PURCHASE_RECEIPT_PUBLISHER_ENABLED: "true" },
        {} as never,
      ),
    ).toThrow(/RECEIPT_PUBLISHER_SIGNER_SECRET_REF/);
  });

  const PUBLISHER = "0x521345A470064991f6f028fb6De413f5f81C5094";

  it("knows account 2 by address alone, without loading any key", () => {
    const setup = receiptsFromEnv(
      { ...base, RECEIPT_PUBLISHER_ADDRESS: PUBLISHER },
      {} as never,
    );
    expect(setup.publisherAddress).toBe(PUBLISHER.toLowerCase());
    expect(setup.publisher).toBeUndefined();
    expect(() =>
      receiptsFromEnv(
        { ...base, RECEIPT_PUBLISHER_ADDRESS: "0x1234" },
        {} as never,
      ),
    ).toThrow(/valid address/);
    // A wrongly capitalised (bad checksum) address is refused, not guessed.
    expect(() =>
      receiptsFromEnv(
        {
          ...base,
          RECEIPT_PUBLISHER_ADDRESS: PUBLISHER.replace("A47", "a47"),
        },
        {} as never,
      ),
    ).toThrow(/valid address/);
  });

  it("refuses a key that belongs to another account than the configured one", () => {
    const env = {
      ...base,
      PURCHASE_RECEIPT_PUBLISHER_ENABLED: "true",
      RECEIPT_PUBLISHER_SIGNER_SECRET_REF: DEV_KEY,
    };
    expect(() =>
      receiptsFromEnv(
        { ...env, RECEIPT_PUBLISHER_ADDRESS: PUBLISHER },
        {} as never,
      ),
    ).toThrow(/not the key of RECEIPT_PUBLISHER_ADDRESS/);
    // The matching address is accepted.
    expect(
      receiptsFromEnv(
        {
          ...env,
          RECEIPT_PUBLISHER_ADDRESS:
            "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
        },
        {} as never,
      ).publisher?.address,
    ).toBe("0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266");
  });

  it("has sensible ceilings, which the environment can change", () => {
    const defaults = publisherOptions({});
    expect(defaults.maxFeePerGasWei).toBe(150n * 10n ** 9n);
    expect(defaults.maxGasPerTransaction).toBe(600_000n);
    expect(defaults.maxTransactionsPerHour).toBe(60);
    const custom = publisherOptions({
      PURCHASE_RECEIPT_MAX_FEE_PER_GAS_GWEI: "60",
      PURCHASE_RECEIPT_MAX_GAS: "400000",
      PURCHASE_RECEIPT_MAX_TX_PER_HOUR: "12",
    });
    expect(custom.maxFeePerGasWei).toBe(60n * 10n ** 9n);
    expect(custom.maxGasPerTransaction).toBe(400_000n);
    expect(custom.maxTransactionsPerHour).toBe(12);
    expect(() => publisherOptions({ PURCHASE_RECEIPT_MAX_GAS: "0" })).toThrow(
      /positive whole number/,
    );
    expect(() =>
      publisherOptions({ PURCHASE_RECEIPT_MAX_FEE_PER_GAS_GWEI: "abc" }),
    ).toThrow(/positive whole number/);
  });

  const ADMIN = "0xA23FE5d918bFbab298d4BDDA7f5Fcdb625091566";

  it("pins the expected administrator, who must differ from the publisher", () => {
    const setup = receiptsFromEnv(
      {
        ...base,
        RECEIPT_ADMIN_ADDRESS: ADMIN,
        RECEIPT_PUBLISHER_ADDRESS: PUBLISHER,
      },
      {} as never,
    );
    expect(setup.adminAddress).toBe(ADMIN.toLowerCase());
    expect(setup.publisherAddress).toBe(PUBLISHER.toLowerCase());
    expect(receiptsFromEnv(base, {} as never).adminAddress).toBeUndefined();
    expect(() =>
      receiptsFromEnv(
        { ...base, RECEIPT_ADMIN_ADDRESS: "0x1234" },
        {} as never,
      ),
    ).toThrow(/RECEIPT_ADMIN_ADDRESS is not a valid address/);
    expect(() =>
      receiptsFromEnv(
        {
          ...base,
          RECEIPT_ADMIN_ADDRESS: PUBLISHER,
          RECEIPT_PUBLISHER_ADDRESS: PUBLISHER.toLowerCase(),
        },
        {} as never,
      ),
    ).toThrow(/must be different accounts/);
  });

  describe("with purchase recording off", () => {
    const off = {
      POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "http://127.0.0.1:1",
      RECEIPT_ADMIN_ADDRESS: "0xA23FE5d918bFbab298d4BDDA7f5Fcdb625091566",
      RECEIPT_PUBLISHER_ADDRESS: "0x521345A470064991f6f028fb6De413f5f81C5094",
    };

    it("still reads the chain and both accounts, but starts no recorder, tracker or publisher", () => {
      const setup = receiptsFromEnv(
        {
          ...off,
          PURCHASE_RECEIPTS_ENABLED: "false",
          PURCHASE_RECEIPT_PUBLISHER_ENABLED: "false",
        },
        {} as never,
      );
      expect(setup.chain).toBeDefined();
      expect(setup.adminAddress).toBe(off.RECEIPT_ADMIN_ADDRESS.toLowerCase());
      expect(setup.publisherAddress).toBe(
        off.RECEIPT_PUBLISHER_ADDRESS.toLowerCase(),
      );
      expect(setup.publishing).toBeDefined(); // registers a deployment only
      expect(setup.recorder).toBeUndefined();
      expect(setup.tracker).toBeUndefined();
      expect(setup.publisher).toBeUndefined();
    });

    it("does not need the pseudonym secret, but without a database cannot register", () => {
      expect(receiptsFromEnv(off, {} as never).recorder).toBeUndefined();
      expect(receiptsFromEnv(off, undefined).publishing).toBeUndefined();
    });

    it("never starts the publisher unless recording is on too", () => {
      const setup = receiptsFromEnv(
        {
          ...off,
          PURCHASE_RECEIPT_PUBLISHER_ENABLED: "true",
          RECEIPT_PUBLISHER_SIGNER_SECRET_REF:
            "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
        },
        {} as never,
      );
      expect(setup.publisher).toBeUndefined();
    });

    it("still rejects bad addresses and the same account twice", () => {
      expect(() =>
        receiptsFromEnv({ ...off, RECEIPT_ADMIN_ADDRESS: "0x12" }, {} as never),
      ).toThrow(/RECEIPT_ADMIN_ADDRESS/);
      expect(() =>
        receiptsFromEnv(
          { ...off, RECEIPT_PUBLISHER_ADDRESS: off.RECEIPT_ADMIN_ADDRESS },
          {} as never,
        ),
      ).toThrow(/different accounts/);
    });

    it("still requires the pseudonym secret the moment recording is on", () => {
      expect(() =>
        receiptsFromEnv(
          { ...off, PURCHASE_RECEIPTS_ENABLED: "true" },
          {} as never,
        ),
      ).toThrow(/RECORD_PSEUDONYM_SECRET/);
    });
  });

  it("says why the automatic publisher is not running", () => {
    const pool = {} as never;
    const off = { POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "http://127.0.0.1:1" };
    expect(receiptsFromEnv(off, pool).publisherState).toBe("recording_off");
    expect(
      receiptsFromEnv(
        {
          ...off,
          PURCHASE_RECEIPTS_ENABLED: "true",
          RECORD_PSEUDONYM_SECRET: "test-only-secret-0123456789abcdef",
        },
        pool,
      ).publisherState,
    ).toBe("switched_off");
  });

  it("keeps keys, calldata, tokens and URLs out of operational messages", () => {
    const key = `0x${"a".repeat(64 + 2)}`;
    const text = describeError(
      new Error(
        `send failed https://rpc.example/v2/AbCdEf0123456789AbCdEf0123456789AbCdEf01 raw ${key} ${"B".repeat(50)}`,
      ),
    );
    expect(text).not.toMatch(/rpc\.example|AbCdEf|a{60}|B{20}/);
    expect(text).toContain("[rpc]");
    // A transaction hash stays: it is public and useful.
    expect(describeError(new Error(`tx 0x${"c".repeat(64)} failed`))).toContain(
      "c".repeat(64),
    );
  });
});
