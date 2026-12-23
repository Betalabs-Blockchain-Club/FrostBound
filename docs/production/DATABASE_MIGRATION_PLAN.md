# Database migration plan (NOT executed)

No remote migration was run. Never run `npm run db:migrate` blindly: the runner (`apps/api/src/db/migrate.ts`) loads the root `.env` and applies to `DATABASE_URL`.

## Facts
- 14 ordered, additive SQL files `apps/api/migrations/0001…0014`, recorded in `schema_migrations`, applied under `pg_advisory_lock(81746231)`, each transactional. Rollback SQL exists in `migrations/rollback/` for 0006, 0008-0014 only; **0001-0005 and 0007 have none**.
- Per `docs/neon-migrations` memory and runbooks, 0001-0009 were applied to the dev Neon on 2026-12-14; 0010-0013 status on the target must be checked; **0014 (Secret Santa) is not applied** to Neon.
- The current Neon endpoint cannot be proven to be production (see audit). Plan assumes a **separate production branch**.

## Sequence
1. **Identify**: Neon console: confirm project, branch name, role, region. Record the endpoint id (not the URL).
2. **Backup (verified)**: create a Neon branch from the target branch ("pre-migration", instant, copy-on-write) and also `pg_dump --format=custom` over the **direct** URL to an encrypted file outside the repo. Verify with `pg_restore --list`.
3. **Restore test**: restore the dump into a throwaway local Postgres 16 (`docker run postgres:16-alpine`) and run the reconciliation queries there.
4. **Snapshot counts** (before): `players`, `player_balances` (sum per resource), `resource_ledger_entries`, inventory rows, purchases, `purchase_receipts` by status, outbox rows, secret-santa tables (if present), `admin_audit_log`. Save to a file.
5. **Dry run**: apply 0001-0014 to the restored local copy with a connection string you pass explicitly (never `.env`): `DATABASE_URL=postgres://…local… node --import tsx apps/api/src/db/migrate.ts` (the runner calls `loadRootEnv()`; set `DATABASE_URL` and confirm it does not override an already-set variable before relying on this, or use `apps/api/scripts/loadtest-server.ts`' inline runner pattern).
6. **Apply remote** (needs your approval): with the **direct** (non-pooler) URL only; pending files in order; observe `schema_migrations`.
7. **Verify**: counts equal step 4 (migrations are additive), balances equal per player (`sum(quantity)` per resource), every purchase still has its ledger entry and receipt row, indexes/constraints present (`\d+` of new tables, `SELECT conname FROM pg_constraint`), startup check `SELECT 1 FROM schema_migrations`.
8. **Smoke**: start API against it with `NODE_ENV=production` config check (`assertProductionConfig`), `/health`, sign in with the two existing accounts.

## Preservation of the two accounts
Firebase identities, admin claims (`AUTH_ADMIN_EMAILS`), player ids and the publisher address (`RECEIPT_PUBLISHER_ADDRESS`, SUBMITTER_ROLE only) are untouched by any step: migrations are additive and nothing here recreates users, rotates keys or changes contract roles. The publisher must not be given admin rights; keep `RECEIPT_ADMIN_ADDRESS` distinct.

## Rollback
- Schema: apply the matching `rollback/*.sql` in reverse order, only for 0006, 0008-0014.
- Data/serious fault: Neon **branch restore** to the "pre-migration" branch (point-in-time within the plan's history window) or `pg_restore` of the verified dump into a new branch, then repoint `DATABASE_URL_POOLED`.
- Stop the API (and so the publisher) before any rollback so no receipt is broadcast mid-restore; the outbox makes a re-run safe.

## Not done
No Neon connection, no restore test, no reconciliation (all need the real target and your approval).
