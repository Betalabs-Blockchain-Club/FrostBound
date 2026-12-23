# Controlled Amoy activation runbook

Contract `0x016d7295c09ce3dec781551ecce34173205818d8` on Polygon Amoy (80002),
deployed by Account 1 `0xA23FE5d918bFbab298d4BDDA7f5Fcdb625091566`, with
Account 2 `0x521345A470064991f6f028fb6De413f5f81C5094` as the only publisher.
Both flags stay `false` until you decide to run this. Nothing here is done for
you.

## Before you start (all read-only)

1. Migrations: `schema_migrations` lists `0012_publisher_outbox.sql` (done).
2. Roles on chain (verified): Account 1 holds DEFAULT_ADMIN and PAUSER, not
   SUBMITTER; Account 2 holds SUBMITTER only; the contract is not paused; the
   runtime code matches this repository's build.
3. Signer (verified): `~/.config/frostbound/secrets/publisher.key.age` and
   `~/.config/frostbound/age-identity.txt` are mode 600 in a mode 700 folder,
   and the key decrypts to Account 2's address.
4. Account 2 holds POL for gas (a batch of ten is about 0.3M gas).

## `.env` for the test

```
PURCHASE_RECEIPTS_ENABLED=true
PURCHASE_RECEIPT_PUBLISHER_ENABLED=true
RECORD_PSEUDONYM_SECRET=<a long random secret; keep it, changing it breaks the link to old receipts>
PURCHASE_RECEIPT_CONTRACT_ADDRESS=0x016d7295c09ce3dec781551ecce34173205818d8
RECEIPT_ADMIN_ADDRESS=0xA23FE5d918bFbab298d4BDDA7f5Fcdb625091566
RECEIPT_PUBLISHER_ADDRESS=0x521345A470064991f6f028fb6De413f5f81C5094
RECEIPT_PUBLISHER_SIGNER_SECRET_REF=age-file:/home/niranjan/.config/frostbound/secrets/publisher.key.age
POLYGON_AMOY_RPC_PRIMARY_SECRET_REF=<your Amoy RPC URL>
```

Leave the ceilings at their defaults (150 gwei, 600000 gas, 60 per hour).
Keep `PURCHASE_RECEIPTS_ENABLED=true` and the publisher flag off first if you
want to see receipts queue as Pending before anything is sent.

## Steps

1. Restart the API. The log shows no key; the Chain page shows the contract,
   Account 1 and 2 roles, and the publisher card "running".
2. As one test player (Google sign-in, Snowflakes only), make one cheap
   purchase. Purchase History shows it **Pending**; Chain shows one pending.
3. Within about 15 s the log prints
   `[receipts] publisher 0x521345…: published a batch in transaction 0x…`.
   The receipt becomes **Confirming**, then **Confirmed** after 5 blocks.
4. Open the transaction link (Amoy Polygonscan). One `PurchaseRecorded`
   event: pseudonymous player reference, item reference, Snowflakes, time.
   No name, email or Firebase id.
5. Buy it again with the same idempotency key (or refresh): still one receipt.

## Stop, pause and roll back

- Stop publishing: set `PURCHASE_RECEIPT_PUBLISHER_ENABLED=false`, restart.
  Purchases keep working and receipts stay Pending.
- Stop recording: set `PURCHASE_RECEIPTS_ENABLED=false`, restart.
- Emergency on chain: Account 1 calls `pause()` from MetaMask. The publisher
  sends nothing while paused. `unpause()` is admin-only.
- Crash mid-publish: restart. The signed transaction is stored before
  broadcast and reconciled on start; it is never sent twice.

## What you will see if something is wrong

- "publisher account does not hold SUBMITTER_ROLE" - the role is missing.
- "contract is paused" - unpause it.
- "Hourly limit … reached" or "fee above ceiling" - a safety limit, raise
  deliberately or wait.
