import { describe, expect, it } from "vitest";
import { ACTIVITY_CATALOGUE_SNAPSHOT, QUEST_BANK } from "@frostbound/contracts";
import {
  MAX_BATCH_LEAVES,
  ZERO_BYTES32,
  encodeRecord,
  rootFromProof,
} from "@frostbound/contracts/records";
import { AUTHORITATIVE_MARKET_CATALOGUE } from "../market/catalogue.js";
import { AUTHORITATIVE_ACHIEVEMENTS } from "../progression/config.js";
import { buildBatch, type SaltedRecord } from "./merkle.js";
import { createRecordMapper, newRecordSalt } from "./records.js";

const map = createRecordMapper("test-only-pseudonym-secret-0123456789");
const scope = {
  chainId: 31337,
  registry: "0x1111111111111111111111111111111111111111",
} as const;
const at = new Date("2026-12-14T10:11:12.987Z");
const playerId = "player_00000000-0000-4000-8000-000000000001";

const salted = (count: number): SaltedRecord[] =>
  Array.from({ length: count }, (_, i) => ({
    record: map.eventParticipation({
      id: `act_${i}`,
      player_id: playerId,
      activity_id: "ice_skating",
      completed_at: at,
    }),
    salt: newRecordSalt(),
  }));

const rows = () => [
  map.questCompleted({
    player_id: playerId,
    quest_id: "snow.first",
    bucket_date: "2026-12-14",
    completed_at: at,
  }),
  map.purchase({
    player_id: playerId,
    item_id: "lantern",
    snowflake_price: 40,
    source_purchase_id: "cottage_decoration_abc",
    created_at: at,
  }),
  map.purchaseRefunded({
    player_id: playerId,
    item_id: "lantern",
    amount: 40,
    source_purchase_id: "cottage_decoration_abc",
    created_at: at,
  }),
  map.achievementUnlocked({
    player_id: playerId,
    achievement_id: "ach_first_spark",
    unlocked_at: at,
  }),
  map.eventParticipation({
    id: "act_1",
    player_id: playerId,
    activity_id: "ice_skating",
    completed_at: at,
  }),
];

describe("record mapping", () => {
  it("is deterministic, in whole seconds, and links a refund", () => {
    const [quest, purchase, refund] = rows();
    expect(rows()).toEqual(rows());
    expect(quest!.occurredAt).toBe(Math.floor(at.getTime() / 1000));
    expect(quest!.amount).toBe(0);
    expect(purchase!.relatedRecordId).toBe(ZERO_BYTES32);
    expect(refund!.relatedRecordId).toBe(purchase!.recordId);
    expect(new Set(rows().map((r) => r.recordId)).size).toBe(rows().length);
  });

  it("puts no player ID in a record or its encoding", () => {
    for (const record of rows()) {
      expect(JSON.stringify(record)).not.toContain("player_");
      expect(encodeRecord(record, newRecordSalt(), scope)).not.toContain(
        Buffer.from(playerId).toString("hex").slice(0, 32),
      );
    }
  });

  it("depends on the secret, and refuses a short one or bad rows", () => {
    const other = createRecordMapper("another-test-only-secret-0123456789ab");
    expect(other.subject(playerId)).not.toBe(map.subject(playerId));
    expect(() => createRecordMapper("short")).toThrow("32 bytes");
    const quest = {
      player_id: playerId,
      quest_id: "snow.first",
      completed_at: at,
    };
    expect(() =>
      map.questCompleted({ ...quest, bucket_date: String(at) }),
    ).toThrow("YYYY-MM-DD");
    expect(() =>
      map.achievementUnlocked({
        player_id: "",
        achievement_id: "ach_first_spark",
        unlocked_at: at,
      }),
    ).toThrow("empty");
  });

  it("accepts every ID the catalogues can put in a row", () => {
    const references = [
      ...ACTIVITY_CATALOGUE_SNAPSHOT.activities.map((a) => a.id),
      ...QUEST_BANK.map((q) => q.id),
      ...AUTHORITATIVE_ACHIEVEMENTS.map((a) => a.id),
      ...AUTHORITATIVE_MARKET_CATALOGUE.map((item) => item.id),
    ];
    expect(references.length).toBeGreaterThan(20);
    for (const reference of references)
      expect(() =>
        map.eventParticipation({
          id: "act_1",
          player_id: playerId,
          activity_id: reference,
          completed_at: at,
        }),
      ).not.toThrow();
  });
});

describe("Merkle batches", () => {
  it("has nothing to anchor when empty", () => {
    expect(buildBatch([], scope)).toBeNull();
  });

  it.each([1, 2, 3, 5, 8, 100, MAX_BATCH_LEAVES])(
    "proves every one of %i records",
    (size) => {
      const batch = buildBatch(salted(size), scope)!;
      expect(batch.leafCount).toBe(size);
      for (const { leaf, proof } of batch.entries)
        expect(rootFromProof(leaf, proof)).toBe(batch.root);
      if (size === 1) {
        expect(batch.root).toBe(batch.entries[0]!.leaf);
        expect(batch.entries[0]!.proof).toEqual([]);
      }
    },
    30_000, // 2,048 records take seconds on a busy machine
  );

  it("gives the same root for the same records in any order", () => {
    const records = salted(5);
    const root = buildBatch(records, scope)!.root;
    expect(buildBatch([...records].reverse(), scope)!.root).toBe(root);
    expect(buildBatch(records, scope)!.root).toBe(root);
  });

  it("refuses the same record twice, even under another salt", () => {
    const [first, second] = salted(2);
    expect(() => buildBatch([first!, second!, first!], scope)).toThrow("twice");
    expect(() =>
      buildBatch([first!, { ...first!, salt: newRecordSalt() }], scope),
    ).toThrow("twice");
  });

  it("leaves purchases and refunds to their own receipts", () => {
    const [, purchase, refund] = rows();
    for (const record of [purchase!, refund!])
      expect(() =>
        buildBatch([{ record, salt: newRecordSalt() }], scope),
      ).toThrow("never in a batch");
  });

  it("refuses more than a batch holds", () => {
    expect(() => buildBatch(salted(MAX_BATCH_LEAVES + 1), scope)).toThrow(
      "at most",
    );
  });
});
