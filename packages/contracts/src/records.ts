/**
 * The canonical format of an anchored game record. Imported as
 * `@frostbound/contracts/records`, by the server and (later) the browser's
 * verification page. The specification is docs/anchoring-format.md.
 *
 * Changing anything that feeds a leaf needs a new schema version.
 */
import { concat, encodeAbiParameters, keccak256, toHex } from "viem";

export type Bytes32 = `0x${string}`;

export const RECORD_SCHEMA_VERSION = 1;
export const RECORD_DOMAIN = "FrostBound.Record";
export const MAX_BATCH_LEAVES = 2048;
/** log2(MAX_BATCH_LEAVES): no honest proof is longer. */
export const MAX_PROOF_LENGTH = 11;
export const ZERO_BYTES32: Bytes32 = `0x${"0".repeat(64)}`;

export const RECORD_TYPES = [
  "quest_completed",
  "purchase",
  "purchase_refunded",
  "achievement_unlocked",
  "event_participation",
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export interface GameRecord {
  schema: typeof RECORD_SCHEMA_VERSION;
  type: RecordType;
  /** Opaque and stable: the same source row always gets the same ID. */
  recordId: Bytes32;
  /** Pseudonym of the player. */
  subject: Bytes32;
  /** A catalogue ID: the quest, item, achievement or activity. */
  reference: string;
  /** For a refund, the purchase's recordId; otherwise zero. */
  relatedRecordId: Bytes32;
  /** Snowflakes for a purchase or refund; otherwise zero. */
  amount: number;
  /** Unix time in whole seconds. */
  occurredAt: number;
}

/** Which deployment a leaf belongs to. */
export interface RecordScope {
  chainId: number;
  registry: `0x${string}`;
}

const BYTES32 = /^0x[0-9a-f]{64}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
/** No spaces, capitals or "@": free text and email addresses cannot fit. */
const REFERENCE = /^[a-z0-9][a-z0-9_.-]{0,95}$/;
const FIELDS = [
  "amount",
  "occurredAt",
  "recordId",
  "reference",
  "relatedRecordId",
  "schema",
  "subject",
  "type",
].join();

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isBytes32 = (value: unknown): value is Bytes32 =>
  typeof value === "string" && BYTES32.test(value);
const isNonZero = (value: unknown): value is Bytes32 =>
  isBytes32(value) && value !== ZERO_BYTES32;
const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

/** Why `value` is not a canonical record, or null if it is one. */
export function recordError(value: unknown): string | null {
  if (!isObject(value)) return "not an object";
  if (Object.keys(value).sort().join() !== FIELDS) return "wrong fields";
  const { type, amount, occurredAt, relatedRecordId } = value;
  if (value["schema"] !== RECORD_SCHEMA_VERSION) return "unknown schema";
  if (!RECORD_TYPES.includes(type as RecordType)) return "unknown type";
  if (!isNonZero(value["recordId"])) return "bad recordId";
  if (!isNonZero(value["subject"])) return "bad subject";
  const reference = value["reference"];
  if (typeof reference !== "string" || !REFERENCE.test(reference))
    return "bad reference";
  if (!isBytes32(relatedRecordId)) return "bad relatedRecordId";
  if ((relatedRecordId !== ZERO_BYTES32) !== (type === "purchase_refunded"))
    return "only a refund has a related record";
  const paid = type === "purchase" || type === "purchase_refunded";
  if (!isCount(amount) || amount > 0 !== paid) return "bad amount";
  if (!isCount(occurredAt) || occurredAt === 0) return "bad occurredAt";
  return null;
}

const LEAF_ENCODING = [
  { name: "domain", type: "bytes32" },
  { name: "chainId", type: "uint256" },
  { name: "registry", type: "address" },
  { name: "schema", type: "uint16" },
  { name: "recordType", type: "bytes32" },
  { name: "recordId", type: "bytes32" },
  { name: "subject", type: "bytes32" },
  { name: "referenceHash", type: "bytes32" },
  { name: "relatedRecordId", type: "bytes32" },
  { name: "amount", type: "uint256" },
  { name: "occurredAt", type: "uint64" },
  { name: "salt", type: "bytes32" },
] as const;

const hashText = (text: string) => keccak256(toHex(text));

/** `abi.encode` of the record: 12 words, one possible encoding. */
export function encodeRecord(
  record: GameRecord,
  salt: Bytes32,
  scope: RecordScope,
): `0x${string}` {
  const problem = recordError(record);
  if (problem) throw new Error(`Invalid record: ${problem}`);
  if (!isBytes32(salt)) throw new Error("Invalid record: bad salt");
  if (!isCount(scope.chainId) || scope.chainId === 0)
    throw new Error("Invalid record scope: chainId");
  if (!ADDRESS.test(scope.registry))
    throw new Error("Invalid record scope: registry");
  return encodeAbiParameters(LEAF_ENCODING, [
    hashText(RECORD_DOMAIN),
    BigInt(scope.chainId),
    scope.registry.toLowerCase() as `0x${string}`,
    record.schema,
    hashText(record.type),
    record.recordId,
    record.subject,
    hashText(record.reference),
    record.relatedRecordId,
    BigInt(record.amount),
    BigInt(record.occurredAt),
    salt,
  ]);
}

/** Hashed twice, so a leaf can never be mistaken for an inner node. */
export const recordLeaf = (
  record: GameRecord,
  salt: Bytes32,
  scope: RecordScope,
): Bytes32 => keccak256(keccak256(encodeRecord(record, salt, scope)));

/** OpenZeppelin's commutative pair hash: the smaller node goes first. */
const hashPair = (a: Bytes32, b: Bytes32) =>
  keccak256(concat(a < b ? [a, b] : [b, a]));

/** The root that `proof` leads to, as `MerkleProof.processProof` computes it. */
export const rootFromProof = (
  leaf: Bytes32,
  proof: readonly Bytes32[],
): Bytes32 => proof.reduce(hashPair, leaf);

/** What a player keeps. The leaf is left out so it must be recomputed. */
export interface RecordReceipt {
  format: "frostbound.receipt";
  version: 1;
  chainId: number;
  registry: `0x${string}`;
  batchId: Bytes32;
  record: GameRecord;
  salt: Bytes32;
  proof: Bytes32[];
}

export function parseReceipt(value: unknown): RecordReceipt | null {
  if (!isObject(value)) return null;
  const { chainId, registry, batchId, record, salt, proof } = value;
  if (value["format"] !== "frostbound.receipt" || value["version"] !== 1)
    return null;
  if (!isCount(chainId) || chainId === 0) return null;
  if (typeof registry !== "string" || !ADDRESS.test(registry)) return null;
  if (!isNonZero(batchId) || !isBytes32(salt)) return null;
  if (recordError(record)) return null;
  if (!Array.isArray(proof) || proof.length > MAX_PROOF_LENGTH) return null;
  if (!proof.every(isBytes32)) return null;
  return value as unknown as RecordReceipt;
}

export type ReceiptCheck =
  | { ok: true; leaf: Bytes32 }
  | {
      ok: false;
      reason:
        | "malformed"
        | "wrong_registry"
        | "batch_not_found"
        | "schema_mismatch"
        | "not_included";
    };

/**
 * Checks a receipt against what the verifier trusts: its own deployment and
 * the batch it read from the contract for `receipt.batchId`. A pass means the
 * record is in that batch, not that the event happened.
 */
export function checkReceipt(
  value: unknown,
  scope: RecordScope,
  batch: { root: Bytes32; schema: number },
): ReceiptCheck {
  const receipt = parseReceipt(value);
  if (!receipt) return { ok: false, reason: "malformed" };
  if (
    receipt.chainId !== scope.chainId ||
    receipt.registry.toLowerCase() !== scope.registry.toLowerCase()
  )
    return { ok: false, reason: "wrong_registry" };
  if (batch.root === ZERO_BYTES32)
    return { ok: false, reason: "batch_not_found" };
  if (batch.schema !== receipt.record.schema)
    return { ok: false, reason: "schema_mismatch" };
  const leaf = recordLeaf(receipt.record, receipt.salt, scope);
  return rootFromProof(leaf, receipt.proof) === batch.root.toLowerCase()
    ? { ok: true, leaf }
    : { ok: false, reason: "not_included" };
}
