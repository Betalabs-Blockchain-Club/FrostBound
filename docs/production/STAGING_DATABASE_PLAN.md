# Staging database plan (preparation only, nothing executed remotely)

Companion to `STAGING_DATABASE_AUDIT.md`. Every remote step below is **not done** and needs your explicit approval.

## 1. Recommended strategy: a new, empty database on a new branch
Neon branching copies all data from the parent (copy-on-write). Branching from `production` or `Development` would put real student records, balances, receipts and signed raw transactions (outbox) into staging, and "cleaning afterwards" is exactly what the brief forbids. So:

1. Create a Neon branch for staging. Make it as **small a copy as you can**: if the console offers only "branch from parent", branch from the **parent at its earliest point or from a brand-new empty project** (a separate Neon *project* named e.g. `frostbound-staging` is the safest; it shares nothing, and its CU-hours are not drawn from the production project's free allowance, but check the free-plan project limit first: **UNVERIFIED**).
2. In that branch/project create a **new database named `frostbound_staging`** and a role for it. **Drop or never use the copied database** if any parent data came with the branch. The tools refuse to run if any non-synthetic player exists.
3. Do not set this URL anywhere in the root `.env`.

## 2. Guard design (what the tools enforce, all verified by tests)
`apps/api/src/db/staging/guard.ts`; CLI `apps/api/scripts/staging.ts`; npm scripts in `apps/api/package.json`.

| Rule | Where |
|---|---|
| Reads only `STAGING_DATABASE_URL`, never `DATABASE_URL`/`.env` (no `--env-file`) | assessTarget |
| Host must be listed in `STAGING_ALLOWED_HOSTS` and end `.neon.tech`; `sslmode` require/verify | assessTarget |
| Database name must match `frostbound_staging*` | assessTarget |
| Refuses a host or db equal to `DATABASE_URL` / `DATABASE_URL_POOLED` / `STAGING_DENY_HOSTS` | assessTarget |
| Refuses `NODE_ENV=production` | assessTarget |
| Writes need the direct (non-`-pooler`) host | assessTarget |
| Writes need `STAGING_CONFIRM_WRITE=staging:<database>:<host first label>` | assessTarget |
| Reset also needs `--i-understand-this-drops-staging` | assessTarget |
| Refuses Development's endpoint/timeline (stored as hash prefixes) and anything in `STAGING_DENY_ID_HASHES` (add production's) | assessIdentity |
| Migrate only if database is empty or carries the `staging_environment` marker; seed/reset/verify need the marker | assessIdentity |
| Refuses if any player is not `stg_…` + `@staging.invalid` | assessIdentity |
| Verify runs in a `READ ONLY` transaction | scripts/staging.ts |
| Loopback only with `STAGING_ALLOW_LOOPBACK=1` (tests) | assessTarget |
| No URL or password in any output or error | tests |

Known limits: the host allow-list and confirmation token rely on you typing the right staging host; the identity check only blocks Development (and ids you add) because production's ids are unknown. The empty-database rule is what protects against an unknown data-bearing branch.

## 3. Sequence (after approval)
Collect, from the Neon console (read-only) for **production**: its endpoint and timeline ids are not visible in the console UI; instead connect once as a read-only role and run `SELECT current_setting('neon.endpoint_id'), current_setting('neon.timeline_id')`, hash them with `echo -n <id> | sha256sum | cut -c1-8`, and set `STAGING_DENY_ID_HASHES`. (Optional hardening.)

```bash
export STAGING_DATABASE_URL='<direct staging URL, sslmode=require>'   # never commit
export STAGING_ALLOWED_HOSTS='<that host>'
export STAGING_DENY_ID_HASHES='<production hashes, comma separated>'   # optional
export STAGING_CONFIRM_WRITE='staging:frostbound_staging:<first label of the host>'
npm run db:staging:migrate --workspace @frostbound/api        # applies 0001..0014 in order
npm run db:staging:seed    --workspace @frostbound/api -- --players 100 --santa 40
npm run db:staging:verify  --workspace @frostbound/api        # expect 25/25 PASS
npm run db:staging:seed    --workspace @frostbound/api -- --players 100 --santa 40   # repeat: no change
```
For the load test of 500 users seed `--players 600`. Maximum 2000.

Reset (destructive, staging only): `npm run db:staging:reset --workspace @frostbound/api -- --i-understand-this-drops-staging`, then migrate and seed again.

## 4. Seed contents
- **Baseline** (`seedBaseline`): `tree_state` singleton only (code defines everything else).
- **Synthetic** (`seedSynthetic`): players `stg_0001…`, email `stg_NNNN@staging.invalid`, display name `Staging Synthetic NNNN`, avatar `avatar_01`, fixed timestamp 2026-12-01; cottages via trigger; one Secret Santa event `santa_stg_event` (open) with the first N players registered and **no pairs** (pairing is left to the app so it can be tested).
- No balances, ledger, purchases, receipts, wallets or admin records. Snowflakes for purchase tests must be added through the application's own paths later; I did not invent ledger rows.
- Deterministic and idempotent: tested twice-in-a-row, row counts unchanged.

## 5. Validation (`db:staging:verify`, 25 checks, read-only)
Migrations applied exactly = files (14, in order); 0014 present; schema equals the snapshot (`schema.snapshot.json`, built from the migrations); all constraints validated; tree row; no non-synthetic players; 15 money/wallet/receipt/audit tables empty; no orphaned player references; every player has a cottage (trigger works); every Secret Santa pair has two members; audit chain intact. Not covered by SQL checks and still to do on a real staging DB: API start + `/health/ready` against Neon, receipt schema writes (receipts stay disabled), real pairing run, load tests (`STAGING_AND_LOAD_PLAN.md`).

## 6. Evidence that this works (local, this session)
- Unit tests: 15 guard tests (target + identity), all pass.
- DB tests (`STAGING_TEST_ADMIN_URL` → local PG17): 8 tests: empty start, 14 migrations in order + rerun, double seed unchanged, 25/25 verify, drift/real-player/orphan detection, Secret Santa slot constraint, marker refusal, reset + rebuild — all pass.
- CLI run end to end on a local database: refused with no URL, wrong db name, no token, no reset flag; migrate → seed ×2 → verify 25/25 → reset → rebuild.
- The API (`loadtest-server`) booted on the seeded staging schema: `/health/ready` ready; Secret Santa status returned `registered` for `stg_0001`, `open` for an unregistered player, 401 unauthenticated.
- **None of this touched Neon.** The only Neon contact was the one read-only catalogue query described in the audit.

## 7. Remaining manual actions and approvals
1. Decide: separate Neon project (recommended) or branch; create it yourself or approve me to.  
2. Create database `frostbound_staging` and a role; supply the direct URL as an env var in your shell (do not paste it into a file I read).
3. Approve running `db:staging:migrate`, `seed`, `verify` against it (I will run nothing until you say so).
4. Optional: production endpoint/timeline hash prefixes for the deny list.
5. Approve whether migration 0014 should also be applied to Development/production (separate decision; still not applied there).
6. Decide whether staging needs real admin testing (requires its own Firebase project, not proposed here).
