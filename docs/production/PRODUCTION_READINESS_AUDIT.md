# Production readiness audit

Audit date 2026-12-22. Read-only except where "Changed" is stated. Nothing was deployed, no remote resource was touched, `.env` was only parsed offline for booleans.

## Infrastructure inventory

| Component | Current location | Config needed | Production target ($0) | Free-tier limits | Migration complexity | Risks |
|---|---|---|---|---|---|---|
| Web app (Vite SPA, `apps/web`) | local dev server | `VITE_API_BASE_URL`, `VITE_FIREBASE_*` at **build time** | Cloudflare Pages | 20,000 files/site, 25 MiB/file, 500 builds/month; static requests unlimited. Build: 583 files, largest <5 MB, 56 MB | Low | Build-time env baked in |
| Static models/audio | `apps/web/public/assets` -> `dist/assets` (opt. models 9.9 MB, avatar 5.6 MB, audio 26 MB) | none | Pages CDN | see above | Low | Polyfork licence unresolved (`docs/polyfork-provenance.md`) |
| API (`apps/api`, plain `node:http`) | local `tsx` | see env table | **Persistent Node host** (see FREE_TIER_ARCHITECTURE) | n/a | Medium | Not Workers-compatible |
| Receipt publisher + tracker | **inside the API process** (`server.ts:307` tracker every 10 s, `server.ts:318` publisher every 15 s, `setInterval`) | `PURCHASE_RECEIPT*`, `RECEIPT_*`, `POLYGON_AMOY_RPC_*_SECRET_REF` | same process as API | needs always-on | Medium | Polls keep Neon awake (see below) |
| PostgreSQL | Neon (Singapore, per `docs/operations/DEPLOYMENT_RUNBOOK.md`) | `DATABASE_URL`, `DATABASE_URL_POOLED` | Neon Free | 100 CU-hours/project/month, 1 GB/project, scale-to-zero after 5 min, no overage billing | Low (same provider) | Dev vs prod branch unverified |
| Redis | none locally (`REDIS_URL` unset) | `REDIS_URL` or `RATE_LIMIT_ALLOW_LOCAL=true` | **None** (single-instance in-memory limits) | Upstash 500K commands/month | n/a | see Capacity |
| Auth | Firebase project `frostbound-d997b` | `AUTH_FIREBASE_PROJECT_ID`, `AUTH_ADMIN_EMAILS`, `AUTH_ALLOWED_EMAIL_DOMAINS`/`AUTH_ALLOWLIST_PATH` | same project | Spark plan; verify console shows no billing | Low | Authorised domains must add the Pages domain |
| Chain | Polygon Amoy (80002) | RPC secret refs, contract + admin/publisher addresses | unchanged | RPC provider free quota unknown | none | RPC key rotation if ever exposed |
| CI | `.github/workflows/ci.yml`, `security.yml` | none | GitHub Actions | free allowance (public repo: unlimited) | none | e2e job is long |
| Secrets | local `.env`, `secrets/` | `file:`/`env:`/`age-file:` refs | host secret store | n/a | Medium | `age` binary needed for `age-file:` |

## Neon branch check (offline, no connection made)

Parsing `DATABASE_URL` and `DATABASE_URL_POOLED` from the root `.env` and printing only booleans:
same compute endpoint id **true**, same database name **true**, same role **true**, same region suffix **true**, pooled host is a `-pooler` host **true**, **`DATABASE_URL` also uses a `-pooler` host (true)**, `NODE_ENV=development`.

- The earlier suspected mismatch no longer exists: both variables now point at **one** endpoint.
- It cannot be proven offline whether that endpoint is the development or the production branch. The runbook calls it "Neon Singapore (development)". **Treat it as development until you confirm the branch name in the Neon console.** Production must be a separate branch/project.
- `DATABASE_URL` (used by the migration runner for DDL and `pg_advisory_lock`) should be the **direct** (non-pooler) host. It currently uses the pooler host. Fix before any production migration.

## API portability facts (from the code)

- Node built-ins used outside tests: `node:crypto` (20 files), `node:http` (11), `node:fs` (10), `node:net` (8), `node:url`, `node:path`, `node:os`, `node:child_process` (`execFileSync` of the `age` binary in `modules/receipts/config.ts:9`).
- DB driver `pg` (TCP), `redis` client (TCP), `firebase-admin`, `viem`, `jose`.
- Two `setInterval` loops (receipts) and an audit-log retry timer: persistent process required.
- No WebSockets. Longest handler: receipt/admin chain calls.
- Per-request cost: every authenticated request ran `players.getOrCreate` = a scan-like SELECT plus an `INSERT … ON CONFLICT DO UPDATE` (a **row write on every request**). Changed, below.

## Findings

| # | Finding | Severity | Evidence | Status |
|---|---|---|---|---|
| 1 | `getOrCreate` wrote a row on every authenticated request | High for Neon free (writes, bloat, CPU) | `players/repository.ts`; micro-benchmark 3,005 -> 22,077 ops/s, row updates ~1/op -> 0 | **Fixed** (read-first by unique `auth_uid`); PG tests 21/21 |
| 2 | Receipt loops query the DB every 10 s/15 s forever, so Neon never scales to zero | High for the 100 CU-hour cap | `server.ts:307,318`. At 0.25 CU always-on: 0.25 x 720 h = 180 CU-h > 100 (assumes 0.25 CU minimum; confirm in console) | Documented, not changed (blockchain path) |
| 3 | Cloudflare Workers free cannot host the API | Blocker for that option | 10 ms CPU, 100k req/day; 400 users x 8 req/min = 3,200/min, budget gone in ~31 min | Documented |
| 4 | Upstash free cannot back per-request rate limiting | Blocker for that option | >=2 `EVAL` per request; 400 users ~107 cmd/s, 500K lasts ~78 min | Use `RATE_LIMIT_ALLOW_LOCAL=true`, one instance |
| 5 | `DATABASE_URL` uses pooler host | Medium | offline probe | Fix before migrating |
| 6 | Migration 0014 (Secret Santa) not applied to Neon | Info | `docs/secret-santa.md` | Plan in DATABASE_MIGRATION_PLAN |
| 7 | `persistence.test.ts` reads `DATABASE_URL_POOLED` | Medium (risk of running tests against real DB if env is exported) | `src/db/persistence.test.ts:16` | Documented; run only with explicit local URL |
| 8 | No SPA security headers | Low | none existed | **Added** `apps/web/public/_headers` |

## Changed in this task
`apps/api/src/players/repository.ts` (read-first lookup), `apps/web/public/_headers` (new), `apps/api/scripts/loadtest-server.ts` (new, local only), `scripts/load/loadtest.mjs` (new), these docs. No remote action.

## Update 2026-12-22 (Phase 1 verification)
Verified by reproduction: **a Neon-style idle-connection termination crashed the API** (no pool `error` listener). Fixed and tested. No SIGTERM handling existed; added. Readiness endpoint and tracker single-flight guard added. DB outage and recovery verified live on a local Postgres. Details and the remaining decisions: `STAGING_AND_LOAD_PLAN.md`.
