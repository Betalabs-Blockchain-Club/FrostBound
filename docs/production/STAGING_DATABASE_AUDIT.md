# Staging database audit (2026-12-22)

Audit only. Nothing was written to any remote database, no branch was created, no `.env` or connection string was changed.

Evidence labels: **VERIFIED** (observed this session), **CODE** (read from the repository), **ASSUMPTION**, **UNVERIFIED** (remote state not observed).

## 1. Method (VERIFIED)
- Read all 14 files in `apps/api/migrations/` and the 8 files in `rollback/`.
- Applied the 14 migrations to a throwaway local PostgreSQL 17 container (created and removed by this audit) to produce a reference schema, and re-ran every migration a second time on it.
- One **read-only** catalogue query against the Development branch (`BEGIN READ ONLY`, then `ROLLBACK`; `node --env-file`, no value printed): schema objects, migration ledger, and per-table **row counts only**. No row content, email or id was read or printed. The query used the existing `DATABASE_URL` (direct host).

## 2. Migrations (VERIFIED + CODE)
| # | File | Adds |
|---|---|---|
| 0001 | initial_persistence | 20 tables: players, balances, ledger, activities, quests, tree, inventory, cottages, diary, wishes, purchase quotes/purchases/observations/audit, wallet_bindings, siwe_nonces. Inserts the one `tree_state` row. |
| 0002 | progression_stats | `player_progression_stats` |
| 0003 | cottage_ownership | 2 columns on cottages, backfill from `players`, **trigger** `players_create_cottage_configuration` + function, `cottage_decoration_purchases` |
| 0004 | daily_quests | `daily_quest_assignments`, `daily_quest_completions` |
| 0005 | player_appearance | `player_appearance`, `player_outfits` |
| 0006 | snowflakes_only | `retired_balances`; moves non-Snowflake balances out of `player_balances` (data-changing, no effect on an empty database) |
| 0007 | player_levels | `purchase_refunds`; drops `daily_quest_completions.community_points` |
| 0008 | treasury_claims | `treasury_claims`, `treasury_state`, `treasury_audit` |
| 0009 | game_settings | `game_settings`, `game_audit` |
| 0010 | purchase_receipts | `purchase_receipts` (FK to cottage_decoration_purchases) |
| 0011 | receipt_publishing | columns on receipts, `receipt_transactions`, `chain_contracts`; **data-changing UPDATE** resetting old submitted/failed receipts to queued |
| 0012 | publisher_outbox | `receipt_publisher_outbox` + one-open-tx-per-sender partial unique index |
| 0013 | admin_audit_log | `admin_audit_log`, 3 functions + purge, 2 append-only triggers (UPDATE/DELETE/TRUNCATE refused) |
| 0014 | secret_santa | 5 tables: events, pairs, participants, messages, reports (FKs to `players`) |

Final schema from migrations 0001–0014 (VERIFIED, local PG17): **44 tables, 305 columns, 135 constraints (excluding NOT NULL), 93 indexes, 3 triggers (2 on admin_audit_log + 1 on players), 6 functions, 0 enums, 0 extensions, 0 RLS tables, 0 policies, 0 explicit GRANTs** (only `REVOKE ALL ON FUNCTION purge_admin_audit FROM PUBLIC`).

Findings
- **Ordering dependencies (CODE):** 0003 needs `players`, `cottage_configurations`; 0010 needs `cottage_decoration_purchases` (0003); 0014 needs `players`. The runner applies files in name order inside one transaction each under advisory lock 81746231.
- **Idempotent (VERIFIED):** all 14 files re-ran without error on a fully migrated database; 0014 also survived rollback then re-apply.
- **Rollbacks (CODE):** exist only for 0006 and 0008–0014. **None for 0001–0005 and 0007.** Rolling back 0006/0011 does not restore data they changed. For staging the answer is "drop and rebuild" (`db:staging:reset`), not rollback.
- **Depends on existing data:** only 0003 (backfill from `players`), 0006 (moves rows), 0011 (UPDATE) — all no-ops on an empty database.
- **Included in staging:** 0014 yes. It is a normal numbered file, so a fresh migrate applies it.
- **Foreign keys are sparse:** only 0010 (receipts→purchases/self) and 0014 (Secret Santa) declare any. Every older table refers to `players` by an unconstrained text `player_id`, so orphans are possible; `db:staging:verify` checks for them.
- **Legacy tables (CODE):** no non-test source file references `wallet_bindings`, `siwe_nonces`, `purchase_quotes`, `purchase_observations`, `purchase_audit_events`, `treasury_*`, `retired_balances`, `player_gameplay_points`, and nothing issues SQL against `purchases` either. They remain in the schema and are kept in staging (schema parity) but must stay empty.

## 3. Remote state: Development branch (read-only)
| Fact | Result | Label |
|---|---|---|
| Server | PostgreSQL 18.7, connecting role is not a superuser | VERIFIED |
| Migrations applied | **13**: 0001–0013 exactly; **0014 is NOT applied** | VERIFIED |
| Tables | 39 (the 44 minus the 5 Secret Santa tables) | VERIFIED |
| Schema drift vs migration files | **None.** Columns, indexes, triggers, functions identical; constraints identical except PG18 lists NOT NULL as 237 constraint rows (a server-version artifact, filtered in the tools) | VERIFIED |
| Extensions / enums / RLS / policies | only `plpgsql`; none; none; none | VERIFIED |
| Branch identity | Neon exposes its own ids to SQL. Development's endpoint and timeline ids were read and are stored **only as 8-character SHA-256 prefixes** in `guard.ts` so the tools refuse it. Neon's console branch name is not visible from SQL, so "this is the branch called Development" is **taken from your statement, not independently proven.** The pooled and direct URLs were already shown (earlier session) to be the same endpoint/database/role. | partly VERIFIED |
| Production branch | **UNVERIFIED** — never connected. Its ids are not known; add them with `STAGING_DENY_ID_HASHES` (see plan). | UNVERIFIED |
| Is Development a mix of demo/test data? | It holds 12 players and ledger/receipt/purchase rows (counts below). Whether any are real students is **not determinable from counts**; treat all as real. | ASSUMPTION |

Development row counts (counts only): players 12, player_balances 15, resource_ledger_entries 61, resource_operations 61, inventory_grants 21, cottage_configurations 18, cottage_decoration_purchases 5, daily_quest_assignments 46, daily_quest_completions 7, activity_completions 10, quest_claims 2, achievement_unlocks 8, diary_entries 7, wishes 11, purchases 6, purchase_quotes 6, purchase_observations 6, purchase_audit_events 6, wallet_bindings 6, siwe_nonces 6, retired_balances 6, player_gameplay_points 6, purchase_receipts 3, receipt_transactions 3, receipt_publisher_outbox 3, chain_contracts 1, game_settings 2, game_audit 9, tree_state 1, rest 0.

## 4. Table inventory and classification
Classes: **A** baseline reference data (required to start) · **B** synthetic only, created by the seed · **B\*** starts empty, filled only by synthetic players through the app, tests or load tools · **C** excluded: never contains anything in staging (verified empty by `db:staging:verify`) · **D** created on demand by an administrator; empty = code defaults.

| Table | Migration | Cols | FKs to | Dev rows (13 migr.) | Class |
|---|---|---|---|---|---|
| `achievement_unlocks` | 0001 | 3 | — | 8 | B* |
| `activity_completions` | 0001 | 7 | — | 10 | B* |
| `admin_audit_log` | 0013 | 10 | — | 0 | C |
| `chain_contracts` | 0011 | 9 | — | 1 | C |
| `cottage_configurations` | 0001 | 5 | — | 18 | B |
| `cottage_decoration_purchases` | 0003 | 6 | — | 5 | B* |
| `daily_quest_assignments` | 0004 | 5 | — | 46 | B* |
| `daily_quest_completions` | 0004 | 5 | — | 7 | B* |
| `diary_entries` | 0001 | 7 | — | 7 | B* |
| `game_audit` | 0009 | 3 | — | 9 | C |
| `game_settings` | 0009 | 3 | — | 2 | D |
| `inventory_grants` | 0001 | 7 | — | 21 | B* |
| `player_appearance` | 0005 | 3 | — | 1 | B* |
| `player_balances` | 0001 | 3 | — | 15 | B* |
| `player_gameplay_points` | 0001 | 2 | — | 6 | C |
| `player_outfits` | 0005 | 3 | — | 0 | B* |
| `player_progression_stats` | 0002 | 4 | — | 8 | B* |
| `players` | 0001 | 10 | — | 12 | B |
| `purchase_audit_events` | 0001 | 6 | — | 6 | C |
| `purchase_observations` | 0001 | 5 | — | 6 | C |
| `purchase_quotes` | 0001 | 12 | — | 6 | C |
| `purchase_receipts` | 0010 | 33 | cottage_decoration_purchases, purchase_receipts | 3 | C |
| `purchase_refunds` | 0007 | 6 | — | 0 | C |
| `purchases` | 0001 | 13 | — | 6 | C |
| `quest_claims` | 0001 | 7 | — | 2 | B* |
| `receipt_publisher_outbox` | 0012 | 13 | — | 3 | C |
| `receipt_transactions` | 0011 | 17 | — | 3 | C |
| `resource_ledger_entries` | 0001 | 11 | — | 61 | B* |
| `resource_operations` | 0001 | 4 | — | 61 | B* |
| `retired_balances` | 0006 | 4 | — | 6 | C |
| `schema_migrations` | 0001 | 2 | — | 13 | A |
| `secret_santa_events` | 0014 | 5 | — | not applied | B |
| `secret_santa_messages` | 0014 | 8 | players, secret_santa_pairs | not applied | B* |
| `secret_santa_pairs` | 0014 | 3 | secret_santa_events | not applied | B* |
| `secret_santa_participants` | 0014 | 5 | players, secret_santa_events, secret_santa_pairs | not applied | B |
| `secret_santa_reports` | 0014 | 9 | players, secret_santa_messages | not applied | B* |
| `siwe_nonces` | 0001 | 9 | — | 6 | C |
| `treasury_audit` | 0008 | 3 | — | 0 | C |
| `treasury_claims` | 0008 | 9 | — | 0 | C |
| `treasury_state` | 0008 | 3 | — | 0 | C |
| `tree_contributions` | 0001 | 8 | — | 0 | B* |
| `tree_state` | 0001 | 4 | — | 1 | A |
| `wallet_bindings` | 0001 | 4 | — | 6 | C |
| `wishes` | 0001 | 7 | — | 11 | B* |

Class counts: A 2 · B 4 · B\* 21 · C 16 · D 1 (44 + the staging-only `staging_environment` marker table, created by the tool, not a migration).

## 5. Baseline data (CODE)
The catalogue, shop items, decorations, quests, achievements, storyline and event definitions are **TypeScript/JSON in the repository** (for example `apps/api/src/modules/activities/catalogue.ts`, `packages/contracts`), not database rows. The complete baseline is therefore:
1. `tree_state` singleton (`singleton=true`, counters 0). Inserted by migration 0001; the seed repeats it with `ON CONFLICT DO NOTHING`.
2. `schema_migrations` ledger (written by the runner).
3. `game_settings` empty → `emptyGameSettings()` in code supplies defaults. Do **not** copy Development's 2 rows or 9 audit rows.
4. `secret_santa_events` is created on first "open registration"; staging pre-creates one fixed event so synthetic registrations exist.
5. Per-player cottage rows come from the trigger.

No other reference data was found. If you expect one I missed (for example an events table), point me at it; I did not invent any.

## 6. Excluded data
Real players, emails, Firebase uids; balances, ledger, purchases, quotes, inventory of real users; receipts, receipt transactions, outbox (signed raw transactions), chain contracts; wallet bindings, SIWE nonces; treasury claims; admin audit rows; admin/game audit history; any token or session; any key or RPC/publisher configuration. These are listed in class C and `MUST_BE_EMPTY` in `apps/api/src/db/staging/operations.ts`.

## 7. Limitations (stated, not hidden)
- Auth: staging uses the dev-only `x-dev-player-id` header (needs `NODE_ENV=development`, no production). That resolver gives **no admin role** (`roles: []`), and `/v1/me` needs Firebase config, so **admin routes and real sign-in cannot be exercised in staging** without a second Firebase project (not created, not proposed here).
- The `statement_timeout` role setting from `docs/security/neon-hardening.md` must be left off (or set to 0) for the role that runs migrations.
- The snapshot was generated on PG17 and matches PG18 apart from the NOT NULL rows; a different Neon major version could change `pg_get_constraintdef` text and show false drift.
