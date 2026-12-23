# FrostBound Registry: implementation plan

Status (2026-12-14): approved with all four recommended choices. **Milestones 1
and 2 are built**. Since then purchases have been taken out of the batches:
each gets its own transaction, specified and built in
[`purchase-receipts.md`](purchase-receipts.md). The contract is at
`contracts/src/FrostBoundRegistry.sol`.

Decisions taken: one shared treasury, no player wallets, no Privy, Firebase
Google Sign-In only, game state in Neon, Polygon Amoy for verifiable records,
no tokens or NFTs, treasury pays gas, records anchored as Merkle roots.

## 1. Existing architecture

| Area                                     | Today                                                                                           | Verdict                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Firebase sign-in, allowlist, admin claim | `apps/api/src/auth`, web sign-in                                                                | **Keep unchanged**                              |
| Privy                                    | `EmbeddedWalletProvider`, `wallet/{embeddedAuth,privy,routes,service}`                          | Remove                                          |
| Wallet linking (SIWE)                    | `wallet/service.ts`, `siwe_nonces`, `wallet_bindings`                                           | Remove code, keep tables                        |
| Starter POL distribution                 | `modules/distribution`                                                                          | Replace; reuse its patterns                     |
| POL purchases                            | `modules/purchases`, quotes in `modules/market`, `FrostBoundPaymentRouter.sol`, sponsored route | Remove                                          |
| Snowflake purchases                      | `modules/cottage`, confirmation popup                                                           | **Keep**; drop the popup's blockchain block     |
| Chain indexer / Observatory              | indexer is wired to a **mock** RPC                                                              | Replace indexer; Observatory shows real batches |
| Solidity tooling                         | none (no compiler, tests or deploy script)                                                      | New                                             |
| Transaction queue                        | sign, save, then broadcast; advisory lock; one claim per player                                 | Reuse the design                                |

Reusable from `distribution/`: advisory-lock store (`postgresStore.ts`),
"save the signed bytes before sending" worker (`worker.ts`), secret references
(`config.ts`), Amoy chain checks and receipts (`viemTreasury.ts`), pause and
audit admin routes.

Not there yet: fee replacement for stuck transactions, a gas budget, batching.

**Live data** (read-only count): 12 players, 6 wallet bindings, 6 POL quotes, 6
POL purchase rows, 0 treasury claims, 0 cottage purchases, 3 daily quest
completions, 6 achievement unlocks, 8 activity completions.

## 2. Smart contract: `FrostBoundRegistry`

OpenZeppelin v5: `AccessControlDefaultAdminRules`, `Pausable`, `MerkleProof`.
Not upgradeable; a change means a new deployment and a new address.

```solidity
struct Batch { bytes32 root; uint64 anchoredAt; uint32 leafCount; uint16 schema; }
mapping(bytes32 batchId => Batch) private batches;

function submitBatch(bytes32 batchId, bytes32 root, uint32 leafCount, uint16 schema)
    external onlyRole(SUBMITTER_ROLE) whenNotPaused;   // reverts if batchId exists
function getBatch(bytes32 batchId) external view returns (Batch memory);
function verify(bytes32 batchId, bytes32 leaf, bytes32[] calldata proof)
    external view returns (bool);
function pause() external onlyRole(PAUSER_ROLE);
function unpause() external onlyRole(DEFAULT_ADMIN_ROLE);

event BatchAnchored(bytes32 indexed batchId, bytes32 indexed root,
    uint32 leafCount, uint16 schema, uint64 anchoredAt);
```

No `payable`, `receive`, `fallback`, withdraw, token, or generic call. A batch
can never be edited or deleted. Pausing stops new batches; reading and
verifying still work.

| Role          | Held by                        | Can                             |
| ------------- | ------------------------------ | ------------------------------- |
| Default admin | a separate, offline key        | grant and revoke roles, unpause |
| Submitter     | the treasury key on the server | submit batches                  |
| Pauser        | admin key and treasury key     | pause                           |

## 3. Records and Merkle trees

The record types, fields, encoding, tree and receipt format are specified in
[`anchoring-format.md`](anchoring-format.md) (milestone 2), which replaces the
sketch that was here. It differs from that sketch in three ways: an explicit
schema field, an opaque `recordId` and a refund link in the leaf, and a fifth
type, `event_participation`, read from `activity_completions`.

- Trees and proofs: `@openzeppelin/merkle-tree` (`SimpleMerkleTree`).
- **On chain:** batch ID, root, count, schema, time. Nothing about a person.

**Collection.** A scheduled job inserts source rows not yet in `chain_records`.
Gameplay code is not touched, a crash loses nothing, and re-running cannot
duplicate. Only rows after `ANCHOR_FROM` are taken, so test data stays out.

**Batching.** Hourly, or sooner at 1,024 pending records; at most 2,048 leaves;
nothing sent when nothing is pending. Membership is set once, in one database
transaction with the batch and its outbox row.

**Public verification.** A player downloads a receipt: record fields, salt,
proof, batch ID. A no-login `/verify` page recomputes the leaf in the browser
and calls `verify` on the contract through a public RPC, against a registry
address built into the web app. It does not need the FrostBound server.

**What this proves:** the server committed to the record by the batch time and
has not altered it since. It does **not** prove the server told the truth.

## 4. Backend (`modules/anchoring`)

- **Signer:** can only sign `submitBatch` to the configured registry, value 0,
  chain 80002, under a gas limit and fee ceiling. No "send to address" method.
- **Outbox:** `QUEUED → SIGNED → SUBMITTED → CONFIRMING → CONFIRMED`, or
  `FAILED` / `NEEDS_REVIEW`. Signed bytes are saved before broadcast.
- **Idempotency:** unique source key, unique leaf, fixed batch ID; the contract
  rejects a repeated batch ID.
- **Recovery:** first ask the contract for `getBatch(id)`. Same root means
  confirmed, whichever transaction did it. Otherwise resend the same bytes.
- **Nonces:** one worker under a Postgres advisory lock. A stuck transaction is
  replaced at the **same nonce** with a higher fee; every hash is kept.
- **Confirmations:** `TREASURY_MIN_CONFIRMATIONS`, then check the event's root.
- **Limits:** daily gas budget, daily batch count, fee ceiling, low-balance
  stop. Reaching one delays anchoring; the game carries on.
- **Admin:** pause, resume, retry, treasury balance, gas spent, failed batches,
  all audit-logged, admin claim required.
- **Logs:** operation IDs and hashes; never keys, secrets or signed bytes.

**API:** `GET /v1/me/records`, `GET /v1/me/records/:id/proof`,
`GET /v1/batches` and `/v1/batches/:id` (public),
`GET /v1/admin/anchoring`, `POST /v1/admin/anchoring/{pause,retry}`.

## 5. Player experience

- **Blockchain Activity** replaces the Wallet destination (village treasury
  room, navigation, guide).
- Tabs: quests, purchase receipts, achievements. Each row is "Waiting for the
  next batch", "Verified" or "Delayed", with a PolygonScan link, "Download
  receipt" and "Check this record".
- Purchase popup: Snowflakes only, plus "A receipt will be added to Blockchain
  Activity."
- Remove every address, balance, connect button, POL amount and wallet notice.

## 6. Removal and migration

### Files to remove

- `apps/web/src/features/wallet/` (all files) and `apps/web/src/demo/wallet.tsx`
- `apps/api/src/modules/wallet/`, `modules/purchases/`, `modules/distribution/`
  (after its patterns move), `modules/chain-indexer/`
- `packages/contracts/src/{wallet,distribution,purchases,checkout}.ts` and tests
- `contracts/FrostBoundPaymentRouter.sol`
- `apps/web/src/features/admin/Distribution.tsx`

### Files to modify

- API: `server.ts`, `main.ts`, `config/features.ts`, `auth/session.ts`,
  `modules/market` (**keep the catalogue**, remove quotes), `modules/cottage`
  (preview route), `modules/observatory`, `modules/admin`
- Web: `App.tsx`, `main.tsx`, `AuthenticatedApp.tsx`, `FeatureScreens.tsx`,
  `checkout/confirmPurchase.tsx`, `village3d/{locations,destinations,
environments,roomCompositions,RoomEnvironment}`, `frosty/script.ts`, `demo/*`
- Shared: `index.ts` (drop `walletStatus`), `market.ts`, `village.ts`,
  `progression.ts`, `optionalFeatures.ts`
- Tests: wallet, distribution and checkout tests go; `e2e/village.spec.ts`,
  demo, market and persistence tests change
- Docs: rewrite `blockchain-setup.md`, `environment.md`,
  `DEPLOYMENT_RUNBOOK.md`; mark ADR-001 to 003 superseded; update README,
  launch and test plans
- Packages: remove `@privy-io/react-auth`, and `jose` if nothing else uses it

### New files

- `contracts/FrostBoundRegistry.sol`, plus a `contracts` workspace with Hardhat,
  tests and a deploy script
- `apps/api/src/modules/anchoring/{records,merkle,batcher,signer,worker,store,config,routes}.ts`
- `apps/api/migrations/0010_chain_registry.sql` and its rollback
- `packages/contracts/src/records.ts` (schema and leaf hashing, shared)
- `apps/web/src/features/activity/{ActivityScreen,VerifyPage}.tsx`
- `docs/decisions/ADR-004-batch-anchoring.md`

### Database

`0010` adds, without altering existing tables:

| Table                        | Holds                                                  | Key constraints                        |
| ---------------------------- | ------------------------------------------------------ | -------------------------------------- |
| `chain_records`              | record fields, subject, salt, leaf, batch ID, position | unique (type, source key), unique leaf |
| `chain_batches`              | root, count, status, block, time                       | primary key batch ID                   |
| `chain_outbox`               | nonce, hashes, signed bytes, fees, attempts            | one per batch                          |
| `chain_state`, `chain_audit` | pause flag, next nonce, admin actions                  |                                        |

Old wallet, purchase and treasury tables stay, unused. Dropping them would be a
separate migration you approve.

### Environment

- **Remove:** `VITE_PRIVY_APP_ID`, `PRIVY_APP_ID`, `PRIVY_APP_SECRET`,
  `PRIVY_JWT_*`, `PRIVY_GAS_SPONSORSHIP_ENABLED`, `STARTER_ALLOCATION_WEI`,
  `DISTRIBUTION_*`, `TREASURY_SAFETY_BUFFER_WEI`, `PLAY_MONEY_POL_RATE_WEI`,
  both payment router addresses, `PURCHASES_ENABLED`, `CHAIN_INDEXER_ENABLED`
- **Keep:** `EVENT_WALLET_ADDRESS`, `EVENT_WALLET_SIGNER_SECRET_REF`,
  `TREASURY_MIN_CONFIRMATIONS`, `TREASURY_RESERVE_WEI`, the RPC variables
- **Add:** `FROSTBOUND_REGISTRY_ADDRESS`, `VITE_FROSTBOUND_REGISTRY_ADDRESS`,
  `RECORD_PSEUDONYM_SECRET`, `ANCHOR_ENABLED` (default `false`), `ANCHOR_FROM`,
  `ANCHOR_INTERVAL_MINUTES`, `ANCHOR_DAILY_GAS_BUDGET_WEI`,
  `ANCHOR_MAX_FEE_PER_GAS_WEI`
- The 0.05 POL allocation and 80 POL cap disappear. The treasury keeps its POL
  for gas.
- Afterwards, by you: delete `secrets/privy-jwt.pem` and delete or rotate the
  Privy app secret.

## 7. Testing

| Area          | Checks                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| Solidity      | roles, duplicate batch ID, zero root, pause, no POL accepted, event fields, proof verify, fuzzed trees             |
| Merkle        | TypeScript and Solidity agree on fixed vectors; wrong field, salt, proof or batch fails; odd and single-leaf trees |
| Authorisation | non-admin and signed-out refused; players see only their own records                                               |
| Duplicates    | collector run twice; two workers at once                                                                           |
| Recovery      | crash before and after broadcast, stuck fee, dropped, reverted, RPC down, already anchored                         |
| Privacy       | scan calldata, events, receipts and logs for email, name, UID, player ID                                           |
| Load          | 1,600 players: 16,000 records a day, batching time, proof latency, API under concurrent play                       |
| Signer        | refuses other targets, values, chains and high fees; key absent from bundle and logs                               |

## 8. Deployment requirements

- A public host for the API with **one** instance, HTTPS, and a secret store.
  None exists in the repository, nor an API `start` script.
- An Amoy RPC with a fallback. `publicnode` answered;
  `rpc-amoy.polygon.technology` did not resolve on the dev machine.
- The treasury key saved as a secret; a separate admin key.
- Deploy the registry, grant roles, verify the source on PolygonScan, record
  the address.
- Gas, measured on a local chain in milestone 1: 74,681 per batch (the same
  for 1 or 2,048 records) and 1,240,564 to deploy. At 25 to 50 gwei that is
  about 0.002 to 0.004 POL a batch, under 0.1 POL a day hourly, and about 0.03
  to 0.06 POL once to deploy.

## 9. Security risks

| Risk                                                                                            | Mitigation                                                             |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Server key stolen: **the whole treasury balance can be taken**, which no contract rule prevents | keep only a small gas float on that key; store secret outside the repo |
| Stolen key submits false batches                                                                | admin pauses and revokes the role; past batches stay                   |
| Server records false events                                                                     | stated limit of this design; audit logs                                |
| Database lost, so proofs are lost                                                               | Neon backups; players keep downloaded receipts                         |
| Pseudonym secret leaks                                                                          | only links records someone already holds; salts still protect leaves   |
| Gas spike drains funds                                                                          | fee ceiling and daily budget                                           |
| Amoy is a testnet and may be reset or retired                                                   | say so in the UI; records stay in Neon and can be re-anchored          |

## 10. Milestones

Each ends with tests passing and your review.

0. Commit the current work (with your approval) so removals are recoverable.
1. Contract, Hardhat workspace, Solidity tests, gas measurement. No deploy.
2. Shared record schema and Merkle code, with cross-language vectors.
3. Migration `0010`, collector and batcher, on a throwaway database.
4. Signer, outbox, worker, recovery, admin controls, against a local chain.
5. Blockchain Activity, receipts, `/verify`, Observatory.
6. Remove Privy, wallets, distribution and POL purchases.
7. Deploy to Amoy (your approval), rehearse, load test, then enable.

Removal comes after the replacement works, so the app never sits half-built.

## Decisions for you

1. **Treasury float.** One treasury key holding about 97.5 POL on a server is
   the largest risk. Recommended: the server key holds about 5 POL and is
   topped up by hand.
2. **Admin key.** Recommended: a second MetaMask account that only manages
   roles.
3. **Old data.** Recommended: anchor nothing from before launch, and leave the
   old tables in place.
4. **Cadence.** Recommended: hourly.
