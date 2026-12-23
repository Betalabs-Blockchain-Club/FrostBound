# FrostBound security remediation log

All changes are uncommitted in the working tree. IDs refer to
`SECURITY_AUDIT_REPORT.md`. "Verified" means the regression test passes and,
where noted, the behaviour was also observed against a running local server.

| ID | Sev | Change | Files | Test | Status |
|---|---|---|---|---|---|
| F-01 | High | Dev header sign-in only for `test`/`development`/`ALLOW_DEV_AUTH`; deny-all resolver when sign-in is missing | `middleware/auth.ts`, `main.ts`, `.env.example` | `guard.test.ts` stand-in sign-in (3) | Verified |
| F-02 | High | New `security/` module: token-bucket limiters (address, public reads, player read/write, chain admin), progressive failed-sign-in lockout, bounded maps, `Retry-After`; per-player limits applied by wrapping the session resolver | `security/rateLimit.ts`, `security/guard.ts`, `server.ts` | `guard.test.ts` (limiter, throttle, address, flood, public, lockout, writes) | Verified incl. live flood probe |
| F-03 | Med | Header size, header/request/keep-alive timeouts, 414 on long URLs, in-flight caps (256 total, 32 per address) | `server.ts`, `security/guard.ts` | `guard.test.ts` in-flight, 414, 413 | Verified incl. slow-header and slow-body probes |
| F-04 | Med | Pool: 5 s connection wait, 15 s `query_timeout`, application name | `db/pool.ts` | `guard.test.ts` database pool | Partly: server-side `statement_timeout` must be set on the role |
| F-05 | Med | Security headers on every response; HSTS in production; `Cache-Control: no-store` | `security/guard.ts`, `server.ts` | `guard.test.ts` headers | Verified by test; ZAP rerun: 0 FAIL, 1 unexplained CORP warning |
| F-06 | Med | No admin without `AUTH_ADMIN_EMAILS` in production; staff tokens re-verified with revocation | `auth/tokens.ts`, `auth/config.ts` | `guard.test.ts` staff tokens (4) | Verified |
| F-07 | Low | Reason length 3-500, id length and pattern checks | `modules/admin/routes.ts`, `modules/game/routes.ts` | `access.test.ts` bounds | Verified |
| F-08 | Low | `URIError` becomes 400; unexpected errors logged as class and request id only | `server.ts` | `access.test.ts` malformed escape | Verified |
| F-09 | Med | `npm audit fix` (non-breaking) | `package-lock.json` | full suite and build | Partly: remaining need major upgrades |
| Test fix | n/a | The furnishing flow test buys every item in seconds; it now raises its own limits | `modules/cottage/flow.test.ts` | itself | Passing |

Not changed on purpose: existing authentication logic, eligibility policy,
gameplay, Snowflake economics, receipt flags, publisher code, the real `.env`,
contracts, migrations, any production or staging system.

Not done, needs a decision or access: F-10 durable audit log (schema change),
F-11 shared limiter store, F-12 refusing raw secrets in production, server-side
`statement_timeout`, edge/WAF configuration, web hosting headers, Firebase 13.

## Rollback
Everything is isolated: delete `apps/api/src/security/`, revert `server.ts`
hunks that mention `guard`, and the others restore the previous behaviour.
Defaults can be tuned without code through `createApiServer({ security })` and
`TRUST_PROXY_HOPS`.

## Round 2 (2026-12-21)
| Item | Change | Files | Test | Status |
|---|---|---|---|---|
| F-10 | Durable, append-only, hash-chained audit log | `migrations/0013_admin_audit_log.sql`, `modules/admin/audit.ts`, `server.ts` | `audit.db.test.ts` (PostgreSQL 16) | Verified locally; not applied to Neon |
| F-04 | Role-level statement_timeout SQL and verification | `docs/security/neon-hardening.md` | none possible without the database | Documented, not executed |
| Config | Production start-up checks | `config/production.ts`, `main.ts` | `production.test.ts`, `startup.test.ts` | Verified |
| F-11 | Redis shared limiter with local fallback | `security/store.ts`, `security/guard.ts`, `main.ts` | `store.redis.test.ts` (Redis 7), `guard.test.ts` | Verified locally |
| F-09 | firebase 13.5.1 | `apps/web/package.json`, lock | web tests, build | Done; zod/uuid remain, documented |
| F-12 | Raw secrets/keys refused in production | `config/production.ts` | `production.test.ts` | Verified |
| CI | Security workflow, gate, gitleaks config, dependabot | `.github/*`, `scripts/audit-gate.mjs`, `.gitleaks.toml` | local equivalents | Not run on GitHub |
| Docker | Hardened API image, compose example | `Dockerfile.api`, `.dockerignore`, `docker-compose.example.yml` | build and run locally | Verified locally |
| CORS | Send configured origin, not the request's | `server.ts` | `guard.test.ts` headers, Semgrep | Verified |
| Contracts | Review only | `SECURITY_AUDIT_REPORT.md` U8 | n/a | No code changed |
