import { describe, expect, it } from "vitest";
import {
  MAX_PROOF_LENGTH,
  checkReceipt,
  encodeRecord,
  parseReceipt,
  recordError,
  recordLeaf,
  rootFromProof,
  type Bytes32,
  type GameRecord,
  type RecordReceipt,
} from "./records.js";

const b = (digit: string): Bytes32 => `0x${digit.repeat(64)}`;
const record: GameRecord = {
  schema: 1,
  type: "purchase",
  recordId: b("1"),
  subject: b("2"),
  reference: "lantern",
  relatedRecordId: b("0"),
  amount: 40,
  occurredAt: 1797206400,
};
const salt = b("3");
const scope = {
  chainId: 80002,
  registry: "0x1111111111111111111111111111111111111111",
} as const;
// Changing either means schema 1 no longer means what it did. The same leaf
// is checked against Solidity in contracts/test/records.test.ts.
const LEAF =
  "0x369b29246c998156a4dbd14330b82c48b48a5bed012e5d47a8c6523b2293280f";
const ROOT =
  "0x1a33e3f6a4e988a7261d9a9a441f9b31c0b503459796e80f1e3df02a7a82de67";

const receipt: RecordReceipt = {
  format: "frostbound.receipt",
  version: 1,
  ...scope,
  batchId: b("5"),
  record,
  salt,
  proof: [b("4")],
};
const batch = { root: ROOT, schema: 1 } as const;

describe("record format", () => {
  it("has a fixed encoding, leaf and pair hash", () => {
    expect((encodeRecord(record, salt, scope).length - 2) / 64).toBe(12);
    expect(recordLeaf(record, salt, scope)).toBe(LEAF);
    expect(rootFromProof(LEAF, [b("4")])).toBe(ROOT);
  });

  it("ignores key order and the address's letter case", () => {
    const reordered = Object.fromEntries(
      Object.entries(record).reverse(),
    ) as unknown as GameRecord;
    expect(recordLeaf(reordered, salt, scope)).toBe(LEAF);
    const upper = "0xABCDEFabcdef1111111111111111111111111111";
    expect(recordLeaf(record, salt, { ...scope, registry: upper })).toBe(
      recordLeaf(record, salt, {
        ...scope,
        registry: upper.toLowerCase() as `0x${string}`,
      }),
    );
  });

  it("commits to every field, the salt and the deployment", () => {
    const refund: GameRecord = {
      ...record,
      type: "purchase_refunded",
      relatedRecordId: b("6"),
    };
    const leaves = [
      recordLeaf(record, salt, scope),
      recordLeaf(refund, salt, scope),
      recordLeaf({ ...refund, relatedRecordId: b("7") }, salt, scope),
      recordLeaf({ ...record, recordId: b("7") }, salt, scope),
      recordLeaf({ ...record, subject: b("7") }, salt, scope),
      recordLeaf({ ...record, reference: "wreath" }, salt, scope),
      recordLeaf({ ...record, amount: 41 }, salt, scope),
      recordLeaf({ ...record, occurredAt: 1797206401 }, salt, scope),
      recordLeaf(record, b("7"), scope),
      recordLeaf(record, salt, { ...scope, chainId: 137 }),
      recordLeaf(record, salt, { ...scope, registry: `0x${"2".repeat(40)}` }),
    ];
    expect(new Set(leaves).size).toBe(leaves.length);
  });

  it("refuses anything that is not canonical", () => {
    const bad: unknown[] = [
      null,
      { ...record, email: "a@b.edu" },
      { ...record, schema: 2 },
      { ...record, type: "gift" },
      { ...record, recordId: b("0") },
      { ...record, subject: b("A") },
      { ...record, reference: "someone@college.edu" },
      { ...record, reference: "A Name" },
      { ...record, reference: "" },
      { ...record, relatedRecordId: b("6") },
      { ...record, amount: 0 },
      { ...record, amount: -1 },
      { ...record, amount: 1.5 },
      { ...record, type: "quest_completed" },
      { ...record, occurredAt: 0 },
      { ...record, occurredAt: "1797206400" },
    ];
    for (const value of bad)
      expect(recordError(value), JSON.stringify(value)).not.toBeNull();
    expect(recordError(record)).toBeNull();
    expect(() => encodeRecord(record, "0x12", scope)).toThrow("salt");
    expect(() =>
      encodeRecord(record, salt, { ...scope, registry: "0x12" }),
    ).toThrow("registry");
  });
});

describe("receipts", () => {
  it("accepts an honest one and says why it rejects others", () => {
    expect(checkReceipt(receipt, scope, batch)).toEqual({
      ok: true,
      leaf: LEAF,
    });
    const reason = (value: unknown, trusted = scope, on = batch) => {
      const result = checkReceipt(value, trusted, on);
      return result.ok ? "accepted" : result.reason;
    };
    expect(reason({ ...receipt, record: { ...record, amount: 4 } })).toBe(
      "not_included",
    );
    expect(reason({ ...receipt, proof: [b("7")] })).toBe("not_included");
    expect(reason({ ...receipt, proof: [] })).toBe("not_included");
    expect(reason(receipt, scope, { ...batch, root: b("7") as never })).toBe(
      "not_included",
    );
    expect(reason(receipt, scope, { ...batch, root: b("0") as never })).toBe(
      "batch_not_found",
    );
    expect(reason(receipt, scope, { ...batch, schema: 2 as never })).toBe(
      "schema_mismatch",
    );
    expect(reason(receipt, { ...scope, chainId: 137 as never })).toBe(
      "wrong_registry",
    );
    expect(reason({ ...receipt, version: 2 })).toBe("malformed");
  });

  it("parses only well-formed receipts, through JSON", () => {
    expect(parseReceipt(JSON.parse(JSON.stringify(receipt)))).toEqual(receipt);
    for (const value of [
      "receipt",
      { ...receipt, batchId: b("0") },
      { ...receipt, proof: ["0x12"] },
      { ...receipt, proof: Array(MAX_PROOF_LENGTH + 1).fill(b("4")) },
      { ...receipt, record: { ...record, amount: -1 } },
    ])
      expect(parseReceipt(value)).toBeNull();
  });
});
