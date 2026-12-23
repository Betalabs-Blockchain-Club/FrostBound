# Rollback runbook

## Triggers
Rollback if any of: `/health` fails 3 checks in a row; `/v1/me` non-200 for the admin or ordinary account; reconciliation mismatch (counts, balances, purchases vs receipts); publisher reports a reverted or stuck outbox row you cannot explain; Neon compute or storage limit reached; wrong branch discovered.

## Web (Pages)
Pages keeps every deployment: in the dashboard promote the previous deployment, or `npx wrangler pages deployment list --project-name frostbound` and redeploy the prior build. No data is involved.

## API
Stop the container first with `docker stop` (SIGTERM; the API drains for up to 15 s and stops the publisher and tracker; a pass cut short is recovered from the outbox). Run the previous image tag (`docker run … frostbound-api:<previous>`). Keep the same environment. Do not run two API instances at once (limits are in-memory; the publisher is guarded by a DB rule but avoid overlap).

## Database
1. Stop the API.
2. Additive-schema fault: apply `apps/api/migrations/rollback/<file>.sql` in reverse order. Only 0006, 0008-0014 have rollbacks; 0001-0005 and 0007 do not, so restore instead.
3. Data fault: restore the "pre-migration" Neon branch, or `pg_restore` the verified dump into a new branch, then point `DATABASE_URL_POOLED` at it.
4. Re-run reconciliation (counts, per-player balances, purchases <-> receipt rows) and start the API.

## Blockchain safety
Receipts already broadcast cannot be unsent. After any database restore older than a published transaction, the DB may lack a receipt row for a transaction that is on chain: **do not re-enable the publisher** until each outbox/receipt row is compared with the chain (the contract rejects duplicate IDs, so a repeat is refused, but verify before resuming). Keep `PURCHASE_RECEIPT_PUBLISHER_ENABLED` unset during recovery. Never change contract roles, pause state or networks as part of a rollback without a separate approval.

## Accounts
Rollback never deletes or recreates Firebase users, player rows, or the publisher/admin identities.
