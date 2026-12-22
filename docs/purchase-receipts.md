# Purchase receipts

Every Snowflake purchase can leave one **public receipt** on Polygon Amoy.
Players need no wallet, pay no POL and sign nothing. Two accounts exist on
chain:

- **Account 1, the administrator** — your MetaMask. It deploys the contract and
  holds `DEFAULT_ADMIN_ROLE` and `PAUSER_ROLE`. It signs only in the browser;
  the server never sees it.
- **Account 2, the automated publisher** — holds `SUBMITTER_ROLE` and nothing
  else (it cannot administer, pause or move anything; the contract holds no
  value). The API signs with it to publish receipts automatically. Its key is
  read only from `RECEIPT_PUBLISHER_SIGNER_SECRET_REF` (a `file:` or `env:`
  reference), is never logged, returned or stored, and the account should hold
  just a little test POL for gas.

Neon stays the source of truth. A receipt is a public, tamper-evident copy of
a purchase that is already settled. If the chain is slow, down, or a
transaction fails, **the purchase is not touched**.

## The flow

1. A player buys with Snowflakes. In the same database transaction the server
   writes the purchase, the Snowflake debit and one `purchase_receipts` row
   (`queued`). Either all of it commits or none of it does.
2. The player sees the purchase in **Purchase History** as **Pending**.
3. Every 15 seconds the publisher takes the oldest queued receipts, at most
   **10** purchases (a refund goes alone, and only after its purchase is
   confirmed), and sends **one** `recordPurchases` transaction. It does
   nothing while the contract is paused or the account lacks the role, and the
   reason is shown on the admin Chain page. Without a publisher the
   administrator can still publish by hand from the Chain page, if their wallet
   holds the submitter role.
4. Once the transaction is mined, its hash goes through the same check
   whoever sent it. The server reads the chain (read-only RPC) and checks,
   independently, that:
   - the chain is Polygon Amoy (80002) and the transaction went to the
     configured contract;
   - it succeeded and its sender holds `SUBMITTER_ROLE`;
   - every `PurchaseRecorded` event matches a queued database row exactly (id,
     player reference, item reference, Snowflakes, time, schema version), and
     there are no events it does not know.
     Only then are the receipts marked published. Re-sending the same hash
     changes nothing, and a receipt can never be published twice.
5. A tracker in the API polls the chain (every 10 s) and follows the
   transaction to **5 confirmations**. Players see **Pending** until then,
   then **Confirmed** with the transaction hash and an Amoy Polygonscan link.

Each purchase has its own `PurchaseRecorded` event, even when ten share a
transaction hash, so each one is verifiable on its own (the event's
`logIndex` is stored with it). Refunds are published alone, and only after the
purchase they refund is confirmed.

### States

| State        | Player sees | Meaning                                          |
| ------------ | ----------- | ------------------------------------------------ |
| `queued`     | Pending     | Settled in Neon, not published yet               |
| `confirming` | Pending     | Mined, fewer than 5 confirmations                |
| `confirmed`  | Confirmed   | 5 confirmations; hash, block and event are shown |

If a transaction reverts, or vanishes from the chain for 30 minutes (a
reorganisation that dropped it), its receipts go back to `queued` and can be
published again. A reorganisation after confirmation is rechecked for 256
blocks and also returns receipts to `queued`. (`submitted` and `failed` are
legacy values from the earlier server-signing design; migration 0011 converts
them to `queued`.)

## What is public, and what is not

On chain: an opaque receipt id, a keyed-hash player reference, a keyed-hash
item reference, the Snowflake price, a timestamp and a schema version. **No**
name, email, Firebase uid or wallet. The references are HMACs under
`RECORD_PSEUDONYM_SECRET` (server side only). Anyone holding the same player's
references can link that player's purchases to each other, and the player can
prove a receipt is theirs through the app. Back the secret up: without it old
receipts cannot be re-derived for verification, and changing it makes new
receipts unlinkable to old ones.

## The contract

`contracts/src/FrostBoundPurchaseReceipt.sol`, built on OpenZeppelin
`AccessControlDefaultAdminRules` and `Pausable`:

- `recordPurchases(PurchaseInput[])` — 1 to 10 purchases, one event each.
  Empty, more than 10, a repeated id or an id already recorded reverts the
  **whole** batch.
- `recordPurchase(...)` — one purchase; `recordRefund(...)` — one refund.
- Roles: `DEFAULT_ADMIN_ROLE` (with a 24 h transfer delay), `SUBMITTER_ROLE`
  (account 2), `PAUSER_ROLE` (the administrator). One wallet may still hold
  all of them. Pausing stops recording only.
- No POL, no tokens, no NFTs, no withdrawal: it cannot hold or move value.

`FrostBoundRegistry` (Merkle roots) is unchanged and **not deployed**.

### Gas (local chain, solc 0.8.28)

| Action                | Gas       |
| --------------------- | --------- |
| Deploy                | 1,288,121 |
| `recordPurchases`, 1  | 54,188    |
| `recordPurchases`, 5  | 165,116   |
| `recordPurchases`, 10 | 303,842   |
| `recordRefund`        | 77,887    |

At 30 gwei, ten receipts cost about 0.009 POL; a deployment about 0.039 POL.
The page shows the live estimate and the maximum cost before you sign.

## API

All admin-only, all read-only towards the chain:

- `GET /v1/admin/chain` — contract, pending list, published transactions.
- `POST /v1/admin/chain/deployment` `{transactionHash}` — records a deployment
  after the server verifies it (creation transaction, success, 5
  confirmations, runtime code hash equals this repository's build, sent by
  `RECEIPT_ADMIN_ADDRESS` which holds admin and pauser but not submitter, and
  `RECEIPT_PUBLISHER_ADDRESS` holding the submitter role only). Refused if
  either address is unset or they are the same.
- `POST /v1/admin/chain/transactions` `{transactionHash}` (refused with 409 `RECEIPTS_DISABLED` while `PURCHASE_RECEIPTS_ENABLED` is off) — verifies and
  records a publishing transaction as described above.

Players: `GET /v1/me/purchases` and `POST /v1/me/purchases/receipts/:id/verify`.
A confirmed receipt is public; viewing it needs no MetaMask.

## Configuration

See `.env.example` section 4: `PURCHASE_RECEIPTS_ENABLED`, the Amoy RPC
(`POLYGON_AMOY_RPC_PRIMARY_SECRET_REF`), `POLYGON_AMOY_CHAIN_ID` (must be
80002), `PURCHASE_RECEIPT_CONTRACT_ADDRESS` (optional pin),
`PURCHASE_RECEIPT_CONFIRMATIONS`, `RECEIPT_PUBLISHER_ADDRESS` (account 2's public address),
`PURCHASE_RECEIPT_PUBLISHER_ENABLED`, `RECEIPT_PUBLISHER_SIGNER_SECRET_REF` and
the ceilings `PURCHASE_RECEIPT_MAX_FEE_PER_GAS_GWEI`, `PURCHASE_RECEIPT_MAX_GAS`
and `PURCHASE_RECEIPT_MAX_TX_PER_HOUR`. The only key the server can ever hold is
account 2's, by reference; account 1 (MetaMask) has no setting at all.

## Database

Migration `0010_purchase_receipts.sql` creates `purchase_receipts`;
`0011_receipt_publishing.sql` adds `log_index` and `block_hash`, makes
`(transaction_hash, log_index)` unique, converts legacy rows to `queued` and
adds `receipt_transactions` and `chain_contracts`; `0012_publisher_outbox.sql`
adds the publisher's crash-recovery log (`receipt_publisher_outbox`). Rollbacks live in
`apps/api/migrations/rollback/`; the rollback of 0011 returns published rows
to `queued`. Older tables from the retired treasury and distribution features
are left in place; dropping them needs its own reviewed migration.

## Failure modes

- **RPC outage:** publishing is refused with a clear message and retried by
  the page; purchases keep working. Errors never include the RPC address.
- **Wrong network / low POL / rejected in MetaMask:** explained on the Chain
  page; nothing is sent.
- **Publisher crashed or the API restarted at any point:** nothing to do. Before
  broadcasting, the publisher signs the transaction locally and saves the signed
  bytes and hash in `receipt_publisher_outbox`. A pass always settles that row
  first: if the transaction is on chain it is verified and attached; if it was
  never sent, the _same signed bytes_ are sent (same hash, so it can land only
  once); if it reverted or its nonce was taken by another transaction it is
  given up and the receipts stay queued for a fresh batch. No new batch is
  built while one is unresolved. A database rule allows one unresolved
  transaction per account, and the contract rejects any ID it already holds, so
  a purchase can never be recorded twice. (Manual publishing: the page keeps an
  unsubmitted hash in the browser.)
- **Fee spikes and runaway sending:** the publisher will not sign above
  `PURCHASE_RECEIPT_MAX_FEE_PER_GAS_GWEI` (default 150), above
  `PURCHASE_RECEIPT_MAX_GAS` (default 600,000), without enough POL for the
  worst case, or beyond `PURCHASE_RECEIPT_MAX_TX_PER_HOUR` (default 60). It
  waits and tries again on the next pass.
- **Contract paused:** recording reverts; receipts stay `queued`.
- **Publisher key:** whoever holds account 2's key can publish receipts, but
  only ones that match the database (the server rejects anything else when it
  checks the transaction) and nothing more. Rotate it by granting the role to a
  new account and revoking the old one from MetaMask.
- **Administrator wallet:** account 1 can pause, grant and revoke roles. Keep
  its recovery phrase offline.
