# Security readiness

Builds on `SECURITY_AUDIT_REPORT.md`, `docs/security/production-config.md`, `AUTHENTICATION_DIAGNOSIS_REPORT.md`. Items marked **verify** need the real environment.

| Area | Repository state | Production requirement |
|---|---|---|
| Fail-closed config | `assertProductionConfig` (`config/production.ts`) refuses start on: `ALLOW_DEV_AUTH`, `VITE_DEMO_MODE=true`, `FIREBASE_AUTH_EMULATOR_HOST`, `CHAIN_INDEXER_ENABLED=true`, non-https/wildcard/local `APP_ORIGIN`, local or non-`sslmode` `DATABASE_URL_POOLED`, bad `TRUST_PROXY_HOPS`, missing Redis unless `RATE_LIMIT_ALLOW_LOCAL=true`, receipts vars when enabled; CI job runs these tests | set `NODE_ENV=production` (currently `development` in `.env`) |
| Dev auth | `x-dev-player-id` only when `NODE_ENV` is `development`/`test` or `ALLOW_DEV_AUTH=true`; never in production | `scripts/load/*` and `loadtest-server.ts` refuse non-loopback and production |
| Firebase | token verified server-side (`auth/tokens.ts`), email verified + eligibility + allowlist, admin by custom claims/`AUTH_ADMIN_EMAILS` | add Pages domain to **authorised domains**; keep admin list minimal; **verify** in console |
| Trusted proxy | `TRUST_PROXY_HOPS` single digit, required | `1` behind Cloudflare Tunnel (**verify** header chain) |
| Rate limits | per-IP, per-user read/write, chain-admin, in-flight caps, auth-failure backoff | in-memory, **one** API instance only (documented opt-out) |
| Timeouts/limits | pool `query_timeout` 15 s, 5 s connect, `max:5`; payload limits in `server.ts` | server-side `statement_timeout` on the role: `docs/security/neon-hardening.md` (not applied remotely) |
| Publisher key | read only from `*_SIGNER_SECRET_REF` (`file:`, `env:`, `age-file:`), never logged/returned; no player route reaches it | store on the host secret store; **do not** put in Pages or Workers |
| Role separation | publisher has SUBMITTER_ROLE only; admin/pauser separate | unchanged; no role change in this work |
| CORS/headers | single `APP_ORIGIN`; API security headers; SPA headers added in `public/_headers` | CSP for the SPA is **not** added: needs testing with Firebase popup and MetaMask |
| Audit log | durable admin audit in Neon (migration 0013) | retention per `docs/security/audit-log.md` |
| Backups | none automated | Neon branch/PITR + verified dump (see DATABASE_MIGRATION_PLAN) |
| RPC key | via secret refs | **rotate if ever exposed**; not verified either way |
| Test hygiene | `persistence.test.ts` uses `DATABASE_URL_POOLED` | never export the real value when running tests |
