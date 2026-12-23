/**
 * The server's own record and tree code, checked against the real registry on
 * a local chain. RecordLeafHarness.sol re-encodes each record in Solidity.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import {
  checkReceipt,
  recordLeaf,
  type Bytes32,
  type GameRecord,
  type RecordReceipt,
} from "@frostbound/contracts/records";
import { network } from "hardhat";
import {
  buildBatch,
  type SaltedRecord,
} from "../../apps/api/src/modules/anchoring/merkle.js";
import {
  createRecordMapper,
  newRecordSalt,
} from "../../apps/api/src/modules/anchoring/records.js";

const { viem } = await network.create();
const client = await viem.getPublicClient();
const [admin, submitter] = await viem.getWalletClients();
const chainId = await client.getChainId();
const harness = await viem.deployContract("RecordLeafHarness");
const map = createRecordMapper("test-only-pseudonym-secret-0123456789");
const random32 = (): Bytes32 => `0x${randomBytes(32).toString("hex")}`;
const at = new Date("2026-12-14T10:11:12Z");

async function deploy() {
  const registry = await viem.deployContract("FrostBoundRegistry", [
    admin!.account.address,
    submitter!.account.address,
    0,
  ]);
  const server = await viem.getContractAt(
    "FrostBoundRegistry",
    registry.address,
    { client: { wallet: submitter! } },
  );
  const scope = { chainId, registry: registry.address };
  const anchor = async (records: SaltedRecord[]) => {
    const batch = buildBatch(records, scope)!;
    const id = random32();
    const hash = await server.write.submitBatch([
      id,
      batch.root,
      batch.leafCount,
      batch.schema,
    ]);
    await client.waitForTransactionReceipt({ hash });
    return { id, ...batch };
  };
  return { registry, scope, anchor };
}

const salted = (record: GameRecord): SaltedRecord => ({
  record,
  salt: newRecordSalt(),
});

/** Purchases are never batched, but their format must still match Solidity. */
function purchaseRecords(): SaltedRecord[] {
  const purchase = {
    player_id: `player_${random32()}`,
    item_id: "lantern",
    source_purchase_id: "cottage_decoration_abc",
    created_at: at,
  };
  return [
    map.purchase({ ...purchase, snowflake_price: 40 }),
    map.purchaseRefunded({ ...purchase, amount: 40 }),
  ].map(salted);
}

/** One of each batched type, then quest completions up to `size`. */
function records(size: number): SaltedRecord[] {
  const player_id = `player_${random32()}`;
  const all: GameRecord[] = [
    map.achievementUnlocked({
      player_id,
      achievement_id: "ach_first_spark",
      unlocked_at: at,
    }),
    map.eventParticipation({
      id: "act_1",
      player_id,
      activity_id: "ice_skating",
      completed_at: at,
    }),
  ];
  while (all.length < size)
    all.push(
      map.questCompleted({
        player_id,
        quest_id: `snow.quest_${all.length}`,
        bucket_date: "2026-12-14",
        completed_at: at,
      }),
    );
  return all.slice(0, size).map(salted);
}

const inSolidity = (
  { record, salt }: SaltedRecord,
  scope: { chainId: number; registry: `0x${string}` },
) =>
  harness.read.leaf([
    BigInt(scope.chainId),
    scope.registry,
    {
      schema: record.schema,
      recordType: record.type,
      recordId: record.recordId,
      subject: record.subject,
      refText: record.reference,
      relatedRecordId: record.relatedRecordId,
      amount: BigInt(record.amount),
      occurredAt: BigInt(record.occurredAt),
      salt,
    },
  ]);

describe("records against FrostBoundRegistry", () => {
  it("encodes a leaf exactly as Solidity does", async () => {
    const { scope } = await deploy();
    for (const entry of [...purchaseRecords(), ...records(4)])
      assert.equal(
        await inSolidity(entry, scope),
        recordLeaf(entry.record, entry.salt, scope),
      );
    // The fixed vector of packages/contracts/src/records.test.ts.
    const b = (digit: string): Bytes32 => `0x${digit.repeat(64)}`;
    assert.equal(
      await inSolidity(
        {
          record: {
            schema: 1,
            type: "purchase",
            recordId: b("1"),
            subject: b("2"),
            reference: "lantern",
            relatedRecordId: b("0"),
            amount: 40,
            occurredAt: 1797206400,
          },
          salt: b("3"),
        },
        { chainId: 80002, registry: `0x${"1".repeat(40)}` },
      ),
      "0x369b29246c998156a4dbd14330b82c48b48a5bed012e5d47a8c6523b2293280f",
    );
  });

  for (const size of [1, 2, 3, 5, 8, 100, 2048])
    it(`verifies every record of a batch of ${size}`, async () => {
      const { registry, scope, anchor } = await deploy();
      const batch = await anchor(records(size));
      const stored = await registry.read.getBatch([batch.id]);
      assert.equal(stored.root, batch.root);
      assert.equal(stored.leafCount, size);

      for (let from = 0; from < size; from += 128) {
        const results = await Promise.all(
          batch.entries
            .slice(from, from + 128)
            .map(({ leaf, proof }) =>
              registry.read.verify([batch.id, leaf, proof]),
            ),
        );
        assert.ok(results.every(Boolean), `from ${from}`);
      }

      // And from a receipt, as a player would check it.
      const { record, salt, proof, leaf } = batch.entries[size - 1]!;
      assert.equal(await inSolidity({ record, salt }, scope), leaf);
      const receipt: RecordReceipt = {
        format: "frostbound.receipt",
        version: 1,
        ...scope,
        batchId: batch.id,
        record,
        salt,
        proof,
      };
      assert.deepEqual(
        checkReceipt(
          JSON.parse(JSON.stringify(receipt)),
          scope,
          stored as {
            root: Bytes32;
            schema: number;
          },
        ),
        { ok: true, leaf },
      );
    });

  it("rejects tampered records, proofs and roots", async () => {
    const { registry, scope, anchor } = await deploy();
    const batch = await anchor(records(5));
    const other = await anchor(records(5));
    const { record, salt, leaf, proof } = batch.entries[0]!;
    const verify = (
      id: Bytes32,
      candidate: Bytes32,
      path: readonly Bytes32[],
    ) => registry.read.verify([id, candidate, path]);

    assert.equal(await verify(batch.id, leaf, proof), true);
    for (const forged of [
      recordLeaf({ ...record, occurredAt: record.occurredAt + 1 }, salt, scope),
      recordLeaf(record, newRecordSalt(), scope),
      recordLeaf(record, salt, { ...scope, chainId: chainId + 1 }),
      recordLeaf(record, salt, {
        ...scope,
        registry: `0x${"2".repeat(40)}`,
      }),
    ])
      assert.equal(await verify(batch.id, forged, proof), false);

    for (const path of [
      [random32(), ...proof.slice(1)],
      proof.slice(0, -1),
      [...proof, random32()],
      [...proof].reverse(),
      batch.entries[1]!.proof,
      [],
    ])
      assert.equal(await verify(batch.id, leaf, path), false);

    assert.equal(await verify(other.id, leaf, proof), false);
    assert.equal(await verify(random32(), leaf, proof), false);
  });

  it("commits to a set, not an order", async () => {
    const { registry, anchor } = await deploy();
    const five = records(5);
    const batch = await anchor(five);
    const reordered = await anchor([...five].reverse());
    assert.equal(reordered.root, batch.root);
    const { leaf, proof } = batch.entries[0]!;
    assert.equal(await registry.read.verify([reordered.id, leaf, proof]), true);
  });

  // Why a verifier must compute the leaf from the record itself: the contract
  // accepts whatever 32 bytes it is given, including the root.
  it("does not by itself prove that a leaf is a record", async () => {
    const { registry, anchor } = await deploy();
    const batch = await anchor(records(8));
    assert.equal(await registry.read.verify([batch.id, batch.root, []]), true);
  });
});
