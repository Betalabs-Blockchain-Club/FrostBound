import { describe, expect, it } from "vitest";
import { Pool } from "pg";
import { receiptsFromEnv, trackerFromEnv } from "./config.js";

const pool = new Pool({ connectionString: "postgres://u:p@127.0.0.1:1/none" });
const RPC = "https://rpc.invalid.example/amoy";
const base = {
  PURCHASE_RECEIPTS_ENABLED: "true",
  POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: RPC,
  RECEIPT_LOCK_DATABASE_URL:
    "postgres://u:p@ep-a.ap-southeast-1.aws.neon.tech/db",
} as NodeJS.ProcessEnv;
const without = (key: string) => {
  const copy = { ...base };
  delete copy[key];
  return copy;
};

describe("tracker-only configuration", () => {
  it("needs only the receipts switch, a database, an RPC and the direct lock URL", () => {
    const setup = trackerFromEnv(base, pool);
    expect(setup.tracker).toBeDefined();
    expect(setup.locks).toBeDefined();
    expect(setup.minConfirmations).toBe(5);
    expect(Object.keys(setup).sort()).toEqual([
      "locks",
      "minConfirmations",
      "store",
      "tracker",
    ]);
  });

  it("does not need, read or validate RECORD_PSEUDONYM_SECRET or any publisher setting", () => {
    expect(() => trackerFromEnv(base, pool)).not.toThrow();
    // Present but garbage: still ignored, and no publisher or signer is built.
    const noisy = {
      ...base,
      RECORD_PSEUDONYM_SECRET: "short",
      PURCHASE_RECEIPT_PUBLISHER_ENABLED: "true",
      RECEIPT_PUBLISHER_SIGNER_SECRET_REF: "env:DOES_NOT_EXIST",
      RECEIPT_PUBLISHER_ADDRESS: "not-an-address",
      PURCHASE_RECEIPT_CONTRACT_ADDRESS: "nope",
    };
    const setup = trackerFromEnv(noisy, pool) as unknown as Record<
      string,
      unknown
    >;
    expect(setup.publisher).toBeUndefined();
    expect(setup.signer).toBeUndefined();
  });

  it("fails closed when anything it does need is missing or invalid", () => {
    const failing: [string, NodeJS.ProcessEnv, RegExp][] = [
      [
        "switch off",
        { ...base, PURCHASE_RECEIPTS_ENABLED: "false" },
        /PURCHASE_RECEIPTS_ENABLED/,
      ],
      [
        "switch unset",
        without("PURCHASE_RECEIPTS_ENABLED"),
        /PURCHASE_RECEIPTS_ENABLED/,
      ],
      ["no rpc", without("POLYGON_AMOY_RPC_PRIMARY_SECRET_REF"), /RPC/],
      [
        "rpc reference to an unset variable",
        {
          ...base,
          POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "env:NOT_SET_ANYWHERE",
        },
        /RPC/,
      ],
      [
        "rpc that is not http(s)",
        { ...base, POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "ftp://x" },
        /http/,
      ],
      [
        "no lock url",
        without("RECEIPT_LOCK_DATABASE_URL"),
        /RECEIPT_LOCK_DATABASE_URL/,
      ],
      [
        "pooled lock url",
        {
          ...base,
          RECEIPT_LOCK_DATABASE_URL:
            "postgres://u:p@ep-a-pooler.ap-southeast-1.aws.neon.tech/db",
        },
        /direct/,
      ],
      [
        "malformed lock url",
        { ...base, RECEIPT_LOCK_DATABASE_URL: "nonsense" },
        /valid URL/,
      ],
      [
        "bad confirmations",
        { ...base, PURCHASE_RECEIPT_CONFIRMATIONS: "0" },
        /CONFIRMATIONS/,
      ],
      ["wrong chain", { ...base, POLYGON_AMOY_CHAIN_ID: "137" }, /Amoy/],
    ];
    for (const [name, env, message] of failing)
      expect(() => trackerFromEnv(env, pool), name).toThrow(message);
    expect(() => trackerFromEnv(base, undefined)).toThrow(/database/);
  });

  it("never echoes an RPC or database URL in an error", () => {
    try {
      trackerFromEnv(
        {
          ...base,
          POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "ftp://user:secretpw@x",
        },
        pool,
      );
    } catch (error) {
      expect(String(error)).not.toMatch(/secretpw|user:/);
    }
  });
});

describe("publisher and purchase configuration still need every secret they use", () => {
  const full = {
    ...base,
    RECORD_PSEUDONYM_SECRET: "x".repeat(40),
  } as NodeJS.ProcessEnv;

  it("recording needs RECORD_PSEUDONYM_SECRET and a database", () => {
    expect(() =>
      receiptsFromEnv(without("RECORD_PSEUDONYM_SECRET"), pool),
    ).toThrow(/RECORD_PSEUDONYM_SECRET/);
    expect(() =>
      receiptsFromEnv({ ...base, RECORD_PSEUDONYM_SECRET: "short" }, pool),
    ).toThrow(/32 bytes|RECORD_PSEUDONYM_SECRET/);
    expect(() => receiptsFromEnv(full, undefined)).toThrow(/database/);
    expect(receiptsFromEnv(full, pool).recorder).toBeDefined();
  });

  it("the publisher needs its key settings and is absent without them", () => {
    expect(receiptsFromEnv(full, pool).publisher).toBeUndefined();
    expect(() =>
      receiptsFromEnv(
        { ...full, PURCHASE_RECEIPT_PUBLISHER_ENABLED: "true" },
        pool,
      ),
    ).toThrow();
    expect(() =>
      receiptsFromEnv(
        {
          ...full,
          PURCHASE_RECEIPT_PUBLISHER_ENABLED: "true",
          RECEIPT_PUBLISHER_SIGNER_SECRET_REF: "env:NOT_SET_ANYWHERE",
        },
        pool,
      ),
    ).toThrow();
  });

  it("with receipts off nothing is recorded, tracked or published (unchanged)", () => {
    const off = receiptsFromEnv(
      { ...base, PURCHASE_RECEIPTS_ENABLED: "false" },
      pool,
    );
    expect(off.recorder).toBeUndefined();
    expect(off.tracker).toBeUndefined();
    expect(off.publisher).toBeUndefined();
  });
});
