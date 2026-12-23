# Phase 1: infrastructure verification, staging and real-host load plan

Status 2026-12-22. Nothing remote was touched: no Neon connection or branch change, no Firebase change, no deployment, no blockchain configuration change, no account change. Local Docker Postgres containers (mine, removed afterwards) were used for the resilience checks.

## 1. Local configuration (booleans/names only)
`NODE_ENV=development`; `APP_ORIGIN` not https; `ALLOW_DEV_AUTH` unset; `REDIS_URL` unset; `DATABASE_URL` and `DATABASE_URL_POOLED` point at one Neon endpoint (same id/db/role/region), both on a `-pooler` host. Production would refuse to start with this file (`assertProductionConfig`): that is the intended fail-closed behaviour. `.env` was not modified.

## 2. Neon branch verification checklist (to run in the Neon console by you; read-only)
- [ ] Project name, region, plan = Free, no payment method attached or usage-based billing off.
- [ ] Branch list: which branch is `main`/default, which is "development", creation dates.
- [ ] For the compute endpoint id behind our `.env` (from the host name's first label, do not paste URLs anywhere): which branch owns it.
- [ ] That branch's row counts for `players`, `purchase_receipts` (are these your real accounts and data?). Decide: is this branch production, development, or both?
- [ ] Compute settings: autoscaling min/max CU (our 180 CU-h/month estimate assumes 0.25), scale-to-zero on, auto-suspend 5 min.
- [ ] Monitoring: CU-hours used this month, storage used (limit 1 GB), connection count.
- [ ] Role used by the API: privileges (no superuser/owner for runtime ideally), `statement_timeout` set per `docs/security/neon-hardening.md` (not yet applied).
- [ ] History/PITR window available on this plan (needed for rollback).
- [ ] Direct vs pooled host strings: migration URL must be the **direct** host (ours is currently a pooler host).
Record answers in this file; do not record URLs or passwords.

## 3. Self-hosted always-on requirements (behind Cloudflare Tunnel)
- **Hardware/OS**: x86-64 or ARM64 Linux, >=1 GB RAM free (API ~150-210 MB RSS measured locally; limit 512 MB in compose), any CPU (one Node process used ~3% in local tests), 2 GB disk, wired network preferred, UPS/auto-power-on after outage, NTP sync (JWT/`iat` and chain timing).
- **Software**: Docker (or Node 22 + systemd), `age` binary only if using `age-file:` secrets (the image includes it), `cloudflared`.
- **Network**: outbound HTTPS/TLS to Neon (5432 or the pooler over TLS), Firebase/Google JWKS, Polygon RPC, Cloudflare. **No inbound ports**: the tunnel dials out. API binds `127.0.0.1:3001`.
- **Tunnel**: named tunnel, public hostname -> `http://127.0.0.1:3001`; `TRUST_PROXY_HOPS=1`; verify the API sees the client IP from the tunnel header (`clientIp`, `security/guard.ts`) before relying on per-IP limits.
- **Process supervision**: `restart: unless-stopped` (compose) or systemd `Restart=always`; `stop_grace_period: 20s` (added to `docker-compose.example.yml`; app force-exits after 15 s).
- **Secrets**: host secret store/`--env-file` with mode 600 outside the repo; publisher key via `file:`/`age-file:` ref; never in Pages.
- **Single instance only**: in-memory rate limits (`RATE_LIMIT_ALLOW_LOCAL=true`); a second instance would double limits. The publisher is cross-instance safe by DB rule, limits are not.
- **Uptime reality**: $0 hardware means no SLA: power, ISP and OS updates cause downtime. Design tolerates it (below). Free monitoring: Cloudflare tunnel status + an external free uptime check of `/health/ready` (not set up, needs approval).

## 4. Can API, publisher and tracker run together as one service?
Yes, reliably, with the changes made below. Evidence and review:

| Concern | Finding | Evidence |
|---|---|---|
| Publisher concurrency | In-process `busy` flag (`publisher.ts:226`) **and** a unique DB index allowing one unresolved outbox tx per account (`0012_publisher_outbox.sql:36`) | code review |
| Tracker overlap | had no guard: `setInterval` 10 s could stack passes on a slow RPC | **Fixed**: in-flight flag in `server.ts` |
| Receipt idempotency | signed tx stored in outbox before broadcast; restart re-sends the same bytes (same hash) or finds it on chain; contract refuses duplicate IDs; `ReceiptPublishing` compares every event to the DB before marking published | `publisher.ts` header, code review; not re-run against a chain |
| Restart recovery | next pass "settles" the outbox first | code review |
| Shutdown | **none**: no SIGTERM/SIGINT handler, so `docker stop` killed in-flight requests and passes at once | grep: no `process.on` | 
| Health | `/health` liveness only; no DB check | `server.ts` |
| DB reconnection | **crash bug**: `pg.Pool` had no `error` listener, so Neon ending an idle connection (suspend/restart) killed the whole API | reproduced locally with `pg_terminate_backend`: process died |
| Neon wake-ups | receipt loops query every 10-15 s and keep Neon awake | audit finding 2 (open) |

### Changes made (all local, tested)
1. `apps/api/src/db/pool.ts`: pool `error` listener (logs only the SQLSTATE). Reproduced crash before, survival after. Test `db/pool.test.ts`.
2. `apps/api/src/main.ts`: graceful SIGTERM/SIGINT: stop accepting, close idle connections, existing close handlers stop receipt loops, flush audit, end pool; forced exit after 15 s. Verified on a real process: exits on SIGTERM and logs the shutdown line.
3. `apps/api/src/server.ts`: `GET /health/ready` (database `SELECT 1`, 2 s timeout, 503 `NOT_READY` without any host detail); tracker single-flight guard. Test `health.test.ts`.
4. Verified live against a local Postgres that I stopped and restarted: with the DB down `/health` stayed 200, `/health/ready` was 503 and the API stayed alive; after the DB returned it recovered **without restart**.
5. `docker-compose.example.yml`: `stop_grace_period: 20s`.
6. `scripts/load/loadtest.mjs`: remote targets only with `--allow-remote <host> --staging-only`.
No change to the receipt/publisher logic, contract addresses, roles or keys.

### Still to decide (not changed)
- Gate the receipt loops so an idle system lets Neon sleep (e.g. skip the DB poll unless a receipt is queued in this process or every 5 min). Touches the blockchain path: needs your review.
- A mid-publish SIGTERM is safe by design but untested against a real chain/outbox here.
- Server-side `statement_timeout`, backup automation, uptime monitor.

## 5. Cloudflare Pages review
- `apps/web/public/_headers` present (security headers, `index.html` no-cache). No `wrangler.toml` yet; Pages needs none for direct upload (`wrangler pages deploy apps/web/dist --project-name frostbound`) or can build from Git (`npm run build`, output `apps/web/dist`, root `/`, Node 22). Build output 583 files (<20,000), largest <5 MB (<25 MiB), SPA fallback is automatic when there is no `404.html`.
- Build-time vars: `VITE_API_BASE_URL` (the tunnel hostname), `VITE_FIREBASE_*`; `VITE_DEMO_MODE` must be unset.
- Needs from you: Cloudflare account/Pages project, custom domain decision, Firebase authorised domain, API CORS `APP_ORIGIN` equal to the Pages origin exactly.
- Not added: CSP (needs Firebase popup + MetaMask testing). Polyfork licence unresolved before public release. `Frostbound Winter Village Festival.webp` ships once.

## 6. Disposable staging environment
Isolation rules: its own **Neon branch/project created by you** (never the real branch), own Firebase **not used** (staging uses the dev-only header with synthetic ids, so no real accounts or tokens are involved), receipts **disabled** (`PURCHASE_RECEIPTS_ENABLED` unset, no keys, no RPC), no Redis, own tunnel hostname that is not linked from the site (ideally behind Cloudflare Access).
1. Approve and create the Neon staging branch from an **empty** schema (not a copy of real data, so no real player data leaves production).
2. On the host: `NODE_ENV=development` + `DATABASE_URL_POOLED=<staging branch>` + `API_PORT`, bind localhost; apply migrations with `apps/api/scripts/loadtest-server.ts` pattern (it refuses non-loopback DB today: add a staging variant only after approval) or the migration runner with explicit `DATABASE_URL`.
3. Seed 1,600 synthetic players `loadtest_NNNN` (`@loadtest.invalid`).
4. Delete the branch after the test.
Hazard: a dev-mode server accepts any `x-dev-player-id`. It must never share a database or hostname with production.

## 7. Real-host load tests (100 / 300 / 500)
Run from a **second machine** (not the host) so the generator does not steal CPU:
```
node scripts/load/loadtest.mjs --url https://<staging-host> --allow-remote <staging-host> --staging-only --users 100 --seconds 300
node scripts/load/loadtest.mjs ... --users 300 --seconds 300
node scripts/load/loadtest.mjs ... --users 500 --seconds 300
```
Collect per run: the JSON (p50/p95/p99, error rate, req/s); host `docker stats` CPU/RSS; Neon console CU-hours, compute size and connections (before/after); API log lines `Database pool:` (idle drops) and any 429/503 (`statuses`). Repeat once with the receipt loops disabled to isolate their Neon cost. Pass criteria to write down before running: error rate <1%, p95 < 500 ms, no pool timeouts, Neon CU-hours extrapolation < 100/month for the expected event length. Tunnel path adds latency: that is the point of testing from outside. Results are staging evidence, still not production capacity.

## 8. Changes required before staging
| # | Change | Type | Status |
|---|---|---|---|
| 1 | Pool error listener | code | done |
| 2 | Graceful shutdown | code | done |
| 3 | Readiness endpoint, tracker guard | code | done |
| 4 | `stop_grace_period` | config | done |
| 5 | Remote-safe load tool flags | tooling | done |
| 6 | `DATABASE_URL` -> direct host for migrations | config | needs you |
| 7 | Staging seed/migrate script for a non-loopback staging DB | tooling | **prepared, not run** (see STAGING_DATABASE_PLAN.md); running it needs approval |
| 8 | Receipt-loop gating for Neon sleep | code (blockchain path) | needs your review |
| 9 | `statement_timeout` on the role | remote DB | needs approval |
| 10 | `NODE_ENV=production`, `APP_ORIGIN` https, `RATE_LIMIT_ALLOW_LOCAL=true`, `TRUST_PROXY_HOPS=1` in the host env | config | needs host |
