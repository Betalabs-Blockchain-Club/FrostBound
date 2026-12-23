/**
 * Builds the tree for one batch with OpenZeppelin's library, whose proofs
 * `FrostBoundRegistry.verify` accepts.
 */
import { SimpleMerkleTree } from "@openzeppelin/merkle-tree";
import {
  MAX_BATCH_LEAVES,
  RECORD_SCHEMA_VERSION,
  recordLeaf,
  type Bytes32,
  type GameRecord,
  type RecordScope,
} from "@frostbound/contracts/records";

export interface SaltedRecord {
  record: GameRecord;
  salt: Bytes32;
}

export interface BuiltBatch {
  /** The arguments of `submitBatch`, apart from the batch ID. */
  root: Bytes32;
  leafCount: number;
  schema: number;
  /** In the order given. */
  entries: (SaltedRecord & { leaf: Bytes32; proof: Bytes32[] })[];
}

/** Each of these gets a transaction of its own (modules/receipts). */
const RECEIPTED_SINGLY = ["purchase", "purchase_refunded"];

/**
 * Null when there is nothing to anchor: the contract refuses an empty batch.
 * The order of `records` does not change the root.
 */
export function buildBatch(
  records: readonly SaltedRecord[],
  scope: RecordScope,
): BuiltBatch | null {
  if (records.length === 0) return null;
  if (records.length > MAX_BATCH_LEAVES)
    throw new Error(`A batch holds at most ${MAX_BATCH_LEAVES} records`);

  if (records.some(({ record }) => RECEIPTED_SINGLY.includes(record.type)))
    throw new Error("Purchases are receipted one by one, never in a batch");

  // One record twice (even under two salts) is a fault in whoever collected
  // it. Identical leaves imply identical IDs, so this covers them too.
  if (
    new Set(records.map(({ record }) => record.recordId)).size !==
    records.length
  )
    throw new Error("A batch cannot hold the same record twice");

  const leaves = records.map(({ record, salt }) =>
    recordLeaf(record, salt, scope),
  );
  // Leaves are sorted by hash before the tree is built.
  const tree = SimpleMerkleTree.of(leaves);
  return {
    root: tree.root as Bytes32,
    leafCount: records.length,
    schema: RECORD_SCHEMA_VERSION,
    entries: records.map(({ record, salt }, index) => ({
      record,
      salt,
      leaf: leaves[index]!,
      proof: tree.getProof(index) as Bytes32[],
    })),
  };
}
