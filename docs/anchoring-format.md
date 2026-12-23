# Anchored record format, schema 1

How a game record becomes a leaf, how leaves become the root that
`FrostBoundRegistry` stores, and how to check one. Nothing is anchored yet:
this is the format and the code for it.

| Code                                        | Holds                                        |
| ------------------------------------------- | -------------------------------------------- |
| `packages/contracts/src/records.ts`         | schema, encoding, leaf, receipt verification |
| `apps/api/src/modules/anchoring/records.ts` | database row to record, pseudonyms, salts    |
| `apps/api/src/modules/anchoring/merkle.ts`  | tree and proofs for one batch                |
| `contracts/test/records.test.ts`            | all of the above against the contract        |

## Record

| Field             | ABI type  | Committed as            | Meaning                                   |
| ----------------- | --------- | ----------------------- | ----------------------------------------- |
| `schema`          | `uint16`  | value                   | `1`                                       |
| `type`            | `bytes32` | keccak256 of the name   | see below                                 |
| `recordId`        | `bytes32` | value                   | opaque, stable ID of the source row       |
| `subject`         | `bytes32` | value                   | pseudonym of the player                   |
| `reference`       | `bytes32` | keccak256 of the string | quest, item, achievement or activity ID   |
| `relatedRecordId` | `bytes32` | value                   | a refund's purchase `recordId`; else 0    |
| `amount`          | `uint256` | value                   | Snowflakes for purchase or refund; else 0 |
| `occurredAt`      | `uint64`  | value                   | Unix seconds, rounded down                |

`reference` must match `^[a-z0-9][a-z0-9_.-]{0,95}$`, so it cannot contain a
space, a capital or `@`. A record with extra or missing fields is refused.

### Source rows

| `type`                 | Table                          | `recordId` key             | `reference`      | `occurredAt`   |
| ---------------------- | ------------------------------ | -------------------------- | ---------------- | -------------- |
| `quest_completed`      | `daily_quest_completions`      | player, quest, bucket date | `quest_id`       | `completed_at` |
| `purchase`             | `cottage_decoration_purchases` | `source_purchase_id`       | `item_id`        | `created_at`   |
| `purchase_refunded`    | `purchase_refunds`             | `source_purchase_id`       | purchase's item  | `created_at`   |
| `achievement_unlocked` | `achievement_unlocks`          | player, achievement        | `achievement_id` | `unlocked_at`  |
| `event_participation`  | `activity_completions`         | row `id`                   | `activity_id`    | `completed_at` |

- **Purchases and refunds are not batched.** Each gets a transaction of its own
  (`docs/purchase-receipts.md`), and `buildBatch` refuses them, so none is
  recorded twice. Their record format above supplies the receipt's IDs.
- There is no "event" table. `event_participation` means one completion of a
  village activity, the nearest thing the database records.
- `bucket_date` must be read as text (`bucket_date::text`). A JavaScript `Date`
  shifts with the server's time zone.
- Not mapped: `quest_claims` (quests awarded by activities),
  `tree_contributions`, and the older POL `purchases`.

### Not committed

Player ID, name, email, Firebase UID, display name, the refund's `actor_id` and
`reason`, idempotency keys, rewards, balances and quest locality.

## Pseudonyms and salts

With `S` = `RECORD_PSEUDONYM_SECRET` (at least 32 bytes) and JSON arrays as
input, so that no two inputs join into the same text:

```
subject  = HMAC-SHA256(S, ["subject", playerId])
recordId = HMAC-SHA256(S, ["record", type, ...key])
salt     = 32 random bytes per record
```

`S` must not change after the first batch: the same row would get a new ID and
could be anchored twice. The salt cannot be derived, so it must be stored with
the record (`chain_records`, milestone 3).

## Leaf

Twelve 32-byte words, which `abi.encode` can write only one way:

```
data = abi.encode(
  keccak256("FrostBound.Record"), chainId, registry, schema,
  keccak256(type), recordId, subject, keccak256(reference),
  relatedRecordId, amount, occurredAt, salt)

leaf = keccak256(keccak256(data))
```

The domain string separates these hashes from any other use, `chainId` and
`registry` tie a leaf to one deployment, and the second hash stops a leaf from
being read as an inner node. Any change here needs a new `schema`.

Fixed vector: type `purchase`, `recordId` `0x11…`, `subject` `0x22…`,
`reference` `lantern`, `relatedRecordId` 0, amount 40, `occurredAt` 1797206400,
salt `0x33…`, chain 80002, registry `0x1111…1111`:

```
leaf                  0x369b29246c998156a4dbd14330b82c48b48a5bed012e5d47a8c6523b2293280f
pair(leaf, 0x44…)     0x1a33e3f6a4e988a7261d9a9a441f9b31c0b503459796e80f1e3df02a7a82de67
```

## Tree and proof

`SimpleMerkleTree` from `@openzeppelin/merkle-tree`, over the leaves above.

1. Sort the leaves by value. Input order therefore does not matter.
2. Store the tree as an array of `2n - 1` nodes, the sorted leaves reversed at
   the end. Node `i` has children `2i + 1` and `2i + 2`.
3. `parent = keccak256(min(a, b) || max(a, b))`.
4. The root is node 0.

With an odd count no leaf is duplicated or padded: some leaves simply sit one
level higher. A **proof** is the list of sibling hashes from the leaf up to the
root; to verify, fold them into the leaf with the pair rule and compare with
the root. This is what `MerkleProof.verifyCalldata` does on chain.

| Case              | Behaviour                                                         |
| ----------------- | ----------------------------------------------------------------- |
| No records        | no batch (`buildBatch` returns null; the contract refuses it too) |
| One record        | root = leaf, proof = `[]`                                         |
| Same record twice | refused, even with two salts                                      |
| Large batch       | at most 2,048 leaves, so a proof has at most 11 hashes            |

A batch commits to a **set**: positions are not proven. The contract also does
not stop the same record appearing in two batches; only the server does.

## Verifying a record

A receipt is JSON:

```json
{
  "format": "frostbound.receipt",
  "version": 1,
  "chainId": 80002,
  "registry": "0x…",
  "batchId": "0x…",
  "record": { "schema": 1, "type": "purchase", "…": "…" },
  "salt": "0x…",
  "proof": ["0x…"]
}
```

The verifier, using its **own** chain ID and registry address:

1. Refuses a receipt that names another chain or registry.
2. Reads `getBatch(batchId)` from the contract; a zero root means never
   anchored. The batch's `schema` must equal the record's.
3. **Computes the leaf from the record and salt.** The receipt carries no leaf.
4. Folds the proof into it and compares with the root (`checkReceipt`), or
   calls `verify(batchId, leaf, proof)`.

Step 3 is essential. The contract accepts any 32 bytes as a leaf, so
`verify(batchId, root, [])` is true for every batch. A `true` from the contract
means something only when the caller computed the leaf from a record.

The player-facing receipts and `/verify` page come in milestone 5.

## What a proof does and does not show

It shows that this exact record was part of a batch the server's key anchored,
no later than the batch's block time, and has not been altered since.

It does **not** show that the event happened, that the server recorded it
correctly or at the stated `occurredAt`, that no other record contradicts it
(a later refund, say), that every event was anchored, or who the player is.

## Privacy

On chain: batch ID, root, leaf count, schema and time. Nothing about a player.

Limits:

- A receipt reveals its record and the `subject`. Two receipts from one player
  show the same `subject`, so sharing them links them.
- Whoever holds `S` and a list of player IDs can link every record to a player.
  The salt still stops them guessing leaves they have not been given.
- Leaf counts show how busy each hour was; a batch of one shows that one thing
  happened then.
- Calling `verify` shows the leaf and proof to the RPC provider.
- A root cannot be removed from the chain. Deleting a player's rows and salts
  leaves an unreadable commitment behind.
