# FrostBound security audit report

Audit date: 2026-12-21. Scope: the whole repository (API, web app, contracts
tooling, CI, configuration). Method: reading the implementation, not the tests;
safe local validation against an in-memory API instance on 127.0.0.1; SAST,
secret scanning, dependency audit and a passive ZAP baseline. Nothing was
committed, pushed or deployed. No real `.env`, key, token or database was read
or used; no transaction was sent.

## 1. Verdict

**Not production-ready as shipped; ready for a limited pilot once the
"before go-live" list in section 9 is done.** The authentication core was
already sound (Firebase signature/issuer/audience/expiry checks, server-side
role enforcement, object access scoped to the session's player, parameterised
SQL, unknown-field rejection, careful publisher-key handling). The material
gaps were around it: no abuse or DoS controls at all, a fail-open sign-in
fallback, no security headers, no query or connection limits. Those are fixed
and tested. What remains is mostly deployment configuration that the repository
cannot enforce (section 9).

Severity counts: Critical 0; High 2 (both fixed); Medium 6 (3 fixed, 2 partly
fixed, 1 open); Low 4 (2 fixed, 2 open); Informational 3.

## 2. Findings

Line numbers are in the files as they are now (after the fix). "Before" says
what the code did.

### F-01 High: gameplay sign-in could fail open to an impersonation header (fixed)
- **Where:** `apps/api/src/middleware/auth.ts:22-66`, `apps/api/src/main.ts:17-36`.
- **Before:** when real sign-in was not configured, `main.ts` fell back to
  `InMemorySessionResolver`, which accepts `X-Dev-Player-Id: <anyone>` whenever
  `NODE_ENV !== "production"`. An unset, mistyped (`prod`) or `staging`
  NODE_ENV on a server with missing auth settings therefore let any caller act
  as any player (spend Snowflakes, read inventories, post as them).
- **Impact:** full account impersonation (not admin: the header grants no roles).
- **Evidence:** unit test reproduces the old behaviour for `NODE_ENV=staging`.
- **Fix:** the header works only for `NODE_ENV` `test`/`development` or an
  explicit `ALLOW_DEV_AUTH=true`, never in production. `main.ts` now uses a
  deny-all resolver when sign-in is missing and the dev stand-in is not
  requested, and logs which mode it is in.
- **Regression tests:** `security/guard.test.ts` "the stand-in sign-in" (3 tests).
- **Retest:** pass. **Remaining risk:** a deployer who sets `NODE_ENV=development`
  *and* leaves auth unconfigured still gets the dev resolver; `.env.example`
  now says so. Production already refuses to start without auth (`auth/config.ts:39`).

### F-02 High: no rate limiting, brute-force throttling or abuse controls (fixed)
- **Where:** none existed; now `apps/api/src/security/{rateLimit,guard}.ts`,
  wired in `server.ts:250-257, 410-420, 605-615`.
- **Before:** every route, including unauthenticated and token-verifying ones,
  was unlimited. A single client could hammer Firebase verification and the
  database, enumerate resources, or guess credentials without delay.
- **Fix:** per-address token bucket (600/min), a tighter bucket for public
  heavier reads (observatory, leaderboards, catalogue; 120/min), per-player
  read (300/min) and write (90/min) buckets applied centrally by wrapping the
  session resolver, a chain-admin bucket (10/min), and a progressive lockout
  for repeated failed sign-ins (15 failures in 15 min, then 30 s, doubling to
  15 min; a blocked address is refused even with a valid token, so good guesses
  cannot be interleaved). `Retry-After` is sent. All maps are bounded.
- **Evidence (bounded local):** 700 sequential requests from one address gave
  607x200 then 93x429; 100 concurrent public reads after that were all 429.
- **Tests:** `security/guard.test.ts` (rate limiter, throttle, flood, public
  reads, lockout incl. valid token, per-player writes).
- **Remaining risk:** limits are per process and in memory (several instances
  multiply them); shared campus NAT addresses share one bucket. See F-15.

### F-03 Medium: no connection, header, body-time or concurrency limits (fixed)
- **Where:** `server.ts:395-406`, `security/guard.ts` (`admit`).
- **Fix:** `maxHeaderSize` 16 KB, `headersTimeout` 15 s, `requestTimeout` 30 s,
  `keepAliveTimeout` 5 s; URL length cap (414 above 2048); at most 256
  requests in flight, 32 per address (503/429 with `Retry-After`).
  Body size caps already existed (16 KB / 64 KB) and are tested.
- **Evidence:** an incomplete request was closed with 408 after 24 s; a 20 KB
  header got 431; a stalled body was closed; oversized body gives 413.
- **Tests:** in-flight cap, 414, 413 in `guard.test.ts`.

### F-04 Medium: no database query or connection-wait bound (partly fixed)
- **Where:** `apps/api/src/db/pool.ts:14-26`.
- **Before:** unbounded query time; 10 s connection wait with a pool of 5, so a
  burst of slow queries could hold callers for long.
- **Fix:** 5 s connection wait, 15 s client-side `query_timeout`, application name.
- **Open:** a *server-side* `statement_timeout` could not be set as a
  connection parameter because Neon's pooler rejects it. Set it on the role:
  `ALTER ROLE <app role> SET statement_timeout = '10s';` (not run: no access to
  the database was used). Until then a timed-out query is abandoned by the
  client but may keep running on the server.

### F-05 Medium: no security headers on API responses (fixed)
- **Where:** `security/guard.ts` `applySecurityHeaders`, applied at `server.ts:410`.
- **Fix:** nosniff, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`,
  Permissions-Policy, COOP, CORP `same-site`, `Cache-Control: no-store` on
  everything, and HSTS when `NODE_ENV=production`.
- **Evidence:** ZAP baseline (local, passive) before the change: 0 FAIL, 2 WARN
  (cacheable content, missing CORP). After the change: 0 FAIL, 66 PASS, 2 WARN:
  "Non-Storable Content" (informational; it is the intended `no-store`) and one
  CORP warning on `GET /health` although the header (`same-site`) is sent and
  asserted by test. I did not establish why ZAP still flags it; treat it as an
  open scanner note, not as a missing header.

### F-06 Medium: admin claim honoured without an allow-list; staff tokens not checked for revocation (fixed)
- **Where:** `auth/tokens.ts:58-125`, `auth/config.ts` (passes `production`).
- **Before:** if `AUTH_ADMIN_EMAILS` was unset any token carrying
  `frostbound_roles: ["admin"]` was an admin. Custom claims can only be set with
  admin credentials, so this is defence in depth. Separately, `verifyIdToken`
  ran without `checkRevoked`, so a disabled or signed-out administrator kept
  access until the 1-hour token expired.
- **Fix:** in production, no list means no admin. Tokens carrying any staff
  role are verified a second time with revocation checking (players are not:
  it costs a lookup per request).
- **Tests:** `guard.test.ts` "staff tokens" (4 tests).
- **Note:** this makes production admin depend on `AUTH_ADMIN_EMAILS`, which
  `auth:grant-admin` already requires.

### F-07 Low: unbounded admin text and an unvalidated query id (fixed)
- **Where:** `modules/admin/routes.ts:23-50`, `modules/game/routes.ts:157-163`.
- **Fix:** refund and game-change reasons limited to 500 characters; ids to 128;
  `playerId` query must match `[A-Za-z0-9_-]{1,128}`.
- **Tests:** `security/access.test.ts` "bounds the fields an administrator can write".

### F-08 Low: malformed %-escape returned 500; unexpected errors were not logged (fixed)
- **Where:** `server.ts:636-660`. Now 400 for `URIError`; unexpected errors log
  only the error class and request id (messages from the database or chain
  client can contain connection details or RPC URLs).

### F-09 Medium: vulnerable dependencies (partly fixed)
See section 6. `npm audit fix` removed the critical (`cross-spawn`) and the
`ws`, `websocket-driver`, `minimatch` advisories. Remaining production-tree
advisories need breaking major upgrades and are not reachable (below).

### F-10 Medium: administrator audit log is not durable (open)
- **Where:** `modules/admin/audit.ts:5` keeps events in an in-memory array.
- **Impact:** audit of refunds, stage changes, moderation and chain actions is
  lost on restart, and a compromised admin session leaves no lasting trace.
- **Recommendation:** persist to an append-only table (new migration; not done
  because it changes the schema and needs a database).

### F-11 Low: rate-limit state is per process (open)
Multiple API instances multiply the limits. Put the same limits at the edge
(section 7) or move the limiter to shared storage when scaling out. With a
proxy, `TRUST_PROXY_HOPS` must be set or every client shares the proxy's bucket.

### F-12 Low: secret reference hardening (open)
`receipts/config.ts:70-80`: `resolveSecret` accepts a raw key as the value
itself, and `file:` references are not checked for permissive modes. The `age-file:`
path (decrypt to memory only, fixed error text) is the safe route and is the
one the code prefers. Recommendation: reject raw values in production.

### F-13 Informational: cottage visit visibility is in memory
`modules/cottage/service.ts:32`. After a restart every cottage reverts to
private, which fails safe.

### F-14 Informational: web hosting headers are not defined in the repository
No deployment target exists yet, so no CSP or frame headers are served for the
SPA. A recommended set is in section 7. `vite.config.ts` ships no source maps
and refuses to build with Demo Mode.

### F-15 Informational: contracts
The Solidity contracts and Hardhat tests were not independently audited here.
The API side of role separation was reviewed (admin vs publisher addresses
must differ, key must match the configured address, hourly transaction and gas
ceilings, no player route can reach signing).

## 3. API route authentication matrix

Enforced in `access.test.ts`: every protected route returns 401 anonymously;
every staff route returns 403 to a plain player; admin-only routes return 403 to
a moderator. Public routes are asserted to contain no email or auth identifiers.

| Class | Routes | Guard |
|---|---|---|
| Public | `GET /health`, `/v1/features`, `/v1/tree/state`, `/v1/community/level`, `/v1/leaderboards`, `/v1/catalogue`, `/v1/item-catalogue`, `/v1/village/state`, `/v1/observatory/feed`, `/v1/observatory/transactions/:hash` | per-address public-read limit |
| Signed-in (own data, session player only) | `/v1/auth/session`, `/v1/me`, `POST /v1/onboarding/complete`, `PATCH /v1/me/profile`, `/v1/players/:id/public`, `/v1/me/{level,avatar,avatar/outfits,cottage*,purchases*}`, `/v1/inventory`, `/v1/activities*`, `/v1/quests/*`, `POST /v1/tree/contributions`, `/v1/achievements/me`, `/v1/diary/entries*`, `/v1/wishes*`, `/v1/community/{feed,reports,wishes/:id/support}`, `/v1/post-office/*`, `/v1/secret-santa/*`, `/v1/kitchen*`, `/v1/announcements`, `/v1/visitors/cottages/:id` | `requireEligiblePlayer`; object ownership by session id |
| Moderator or admin | `/v1/admin/moderation/reports*`, `/v1/admin/post-office/reports*` | `requireStaffRole(MODERATOR_ROLES)` |
| Any staff | `/v1/admin/context`, `/v1/admin/audit` | `requireStaffRole(STAFF_ROLES)` |
| Admin only | `/v1/admin/purchases`, `/v1/admin/refunds`, `/v1/admin/game*`, `/v1/admin/secret-santa/draw`, `/v1/admin/chain*` (3 routes) | `requireStaffRole(["admin"])`; chain routes also 10/min |

No webhook, upload, WebSocket or password/OTP/reset endpoint exists, so those
checks are not applicable. Sign-in is Google-only through Firebase.

## 4. Areas reviewed and found sound
- Token verification: Admin SDK checks signature, issuer, audience, expiry;
  code additionally requires provider `google.com`, a verified email, an
  eligible domain and an allow-listed address; emulator host is refused.
- IDOR/BOLA: handlers take the player from the session; client-supplied
  `playerId` in bodies is rejected as an unknown field (diary, profile) and
  other players' entries return 404 (tested).
- SQL: all values are bound parameters. The three dynamic constructions
  (`players/repository.ts:215`, `receipts/store.ts:208,280-308`) interpolate
  only fixed column names and `$n` placeholders.
- Mass assignment: profile, onboarding, diary and admin bodies use field
  allow-lists.
- CORS: exact match to `APP_ORIGIN` (Semgrep's one finding is a false
  positive); credentials are bearer tokens, so CSRF does not apply.
- XSS: no `dangerouslySetInnerHTML`, `innerHTML`, `eval` in the web source;
  external links use `rel="noreferrer"`. Browser storage holds only
  preferences and public transaction hashes, never tokens (Firebase manages its
  own session store).
- Secrets: `.env` and `secrets/` are git-ignored and untracked.

## 5. Secret exposure assessment
- Gitleaks over the 23 commits of history: no leaks.
- Gitleaks over the working tree (apps, packages, contracts, scripts, docs; the
  root `.env` was deliberately excluded): 6 matches, all benign: three test
  tokens, the publicly known Hardhat account #0 test key in a test fixture, and
  the Firebase web API key in a git-ignored `dist` build (public by design;
  restrict it by HTTP referrer in the Google Cloud console).
- API and logs: unexpected errors log class and request id only; error bodies
  contain no stack traces (tested).

## 6. Dependency vulnerability summary
`npm audit` before: 18 (1 critical, 12 high, 4 moderate, 1 low). After
`npm audit fix`: 14 (0 critical, 10 high, 4 moderate); in the production tree
9 (0 critical, 5 high, 4 moderate).
- Fixed: `cross-spawn` (critical), `ws`, `websocket-driver`, `minimatch`.
- Open, production tree: `firebase`/`@firebase/firestore`/`@grpc/grpc-js`
  (needs firebase 13, major). The web app imports only Firebase Auth; no source
  file imports Firestore or gRPC, so the advisories are not reachable.
  `@openzeppelin/merkle-tree` -> `@metamask/utils` -> `uuid` (moderate; fix is a
  major downgrade; the code does not pass a `buf` argument).
- Open, development tooling only: `hardhat` and `zod` packages.
Re-run `npm audit` before release and plan the Firebase 13 upgrade.

## 7. Infrastructure assessment
- **Containers:** no Dockerfile or Compose file exists, no Redis, no WebSocket
  server. CI (`.github/workflows/ci.yml`) uses read-only `contents` permission
  and no secrets.
- **TLS/HTTPS:** the API speaks plain HTTP and expects TLS termination in front;
  HSTS is sent when `NODE_ENV=production`.
- **Network layer (cannot be done in code):** ICMP/SYN floods and volumetric
  HTTP floods belong at the edge: use the host's or a CDN's DDoS protection,
  keep the database reachable only from the API (Neon IP allow-list), do not
  expose the API port directly, and mirror the limits at the load balancer
  (e.g. 600 requests/min/address). No flood beyond the bounded local probes
  above was run.
- **Recommended headers for the web host:**
  `Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; font-src 'self'; connect-src 'self' <API origin> https://*.googleapis.com https://*.firebaseio.com https://securetoken.googleapis.com https://identitytoolkit.googleapis.com; worker-src 'self' blob:; frame-src https://*.firebaseapp.com https://accounts.google.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`
  (test against the 3D scene and Google sign-in before enforcing; start with
  `Content-Security-Policy-Report-Only`), plus `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, HSTS, and
  `Cross-Origin-Opener-Policy: same-origin-allow-popups` (Google sign-in popup).
- **Backups/recovery:** Neon point-in-time restore is the only copy of player
  state; the audit log (F-10) is not in it. Not tested here.
- **Debug endpoints:** none found; the `__view`/`__camera`/`__brand` hooks are
  `import.meta.env.DEV` only.

## 8. Blockchain and publisher assessment
- Key handling: `age-file:` decrypts into memory through a pipe with a fixed
  error message, a 10 s timeout and a 64 KB cap; the key must match
  `RECEIPT_PUBLISHER_ADDRESS`; admin and publisher addresses must differ.
- Players have no route that signs, publishes or chooses a contract call; chain
  routes are admin-only, audited, and (now) limited to 10/min per admin.
- Publisher limits exist (transactions per hour, gas ceiling, fee ceiling);
  receipts are recorded per purchase and verified by id.
- Chain id is pinned to 80002; RPC URLs come from secret references and are not
  logged by the new error path. RPC URL scheme is not validated (operator-set).
- No transaction was sent, no contract permission changed, no key read.

## 9. Before go-live checklist (not enforceable in code)
1. `NODE_ENV=production`, `AUTH_ADMIN_EMAILS` set, `TRUST_PROXY_HOPS` set to the
   real proxy count, `APP_ORIGIN` set; leave `ALLOW_DEV_AUTH` unset.
2. `ALTER ROLE ... SET statement_timeout` on the Neon application role (F-04).
3. Edge DDoS/WAF protection and the web headers in section 7.
4. Restrict the Firebase web API key by referrer; disable unused sign-in methods.
5. Persist the admin audit log (F-10) or ship it to external log storage.
6. Plan the Firebase 13 upgrade; re-run `npm audit`, Semgrep and Gitleaks in CI.
7. Run the ZAP baseline against staging with the real headers and web host.

## 10. Tools run
Semgrep (typescript, nodejs, security-audit, jwt rulesets; 1 finding, false
positive), Gitleaks (history and tree), `npm audit`, OWASP ZAP baseline (local,
passive, 0 FAIL), bounded socket probes (slow headers, oversized header, flood,
slow body), the full automated suite.

---

# Update 2 (2026-12-21): remaining remediation

Everything below was done without touching production, the Neon database, the
real `.env`, any key, or the chain. Local throwaway services were used for
verification: PostgreSQL 16 and Redis 7 containers on 127.0.0.1, removed
afterwards. One caution: a Gitleaks run with `--no-git` over the repository root
processed the real `.env` inside the container (output redacted and not read;
only the count was seen). CI will not have that file; run local scans per
directory as in section 5.

## U1. Persistent admin audit log (F-10) - fixed, verified locally
- `apps/api/migrations/0013_admin_audit_log.sql` (rollback in
  `migrations/rollback/0013_admin_audit_log.sql`), `modules/admin/audit.ts`,
  wired at `server.ts` (`new AdminAuditService(deps.databasePool)`, loaded in
  `ready`, flushed on close). Design, retention and grants: `docs/security/audit-log.md`.
- Append-only by trigger (UPDATE/DELETE/TRUNCATE refused for every role),
  hash-chained rows with `verify_admin_audit_chain()`, 365-day purge floor, writes
  only through `append_admin_audit()`; the API role needs INSERT/SELECT only.
- Verified by `modules/admin/audit.db.test.ts` (7 tests, PostgreSQL 16):
  idempotent migration, repeated id, refused changes, tamper detection, purge
  rules, length limits, restart reload, retry when the database is down.
  Skipped unless `TEST_DATABASE_URL` is set.
- **Not verified:** the migration on Neon itself. Apply it to a Neon branch first.
- **Residual:** events queued in memory when the process dies are lost; the
  audit action is recorded after the action, not before.

## U2. Neon statement_timeout (F-04) - documented, not executed
`docs/security/neon-hardening.md` has the exact `ALTER ROLE` SQL, the
verification queries and shell command, rollback, and a least-privilege API role.
Status stays **open until you run it** and see `SHOW statement_timeout` = 10s.

## U3. Production configuration - enforced and tested
- `apps/api/src/config/production.ts`, called first in `main.ts`. 24 unit tests
  (`config/production.test.ts`) plus a test that starts the real entry point
  with a hostile environment (`config/startup.test.ts`): it exits 1, names
  `ALLOW_DEV_AUTH`, `APP_ORIGIN`, `TRUST_PROXY_HOPS`, `REDIS_URL`, prints no value
  and never reaches the database or a port.
- Enforced: dev conveniences off; one https `APP_ORIGIN`; explicit
  `TRUST_PROXY_HOPS`; auth and `AUTH_ADMIN_EMAILS` present; pooled DB URL with
  `sslmode=require`; `rediss://` with password; secrets as references (raw
  keys or URLs refused); publisher key `age-file:`; chain id 80002.
- Full variable-by-variable table, cookies (none), CORS, Firebase console
  restrictions, headers, Redis and Postgres notes: `docs/security/production-config.md`.
- **Limit:** `NODE_ENV` itself cannot be enforced in code (see that document).
- **Semgrep CORS finding removed** by sending the configured origin instead of
  echoing the request's (`server.ts` `applyCors`); Semgrep now exits clean.

## U4. Dependencies - mostly fixed
`firebase` 12 -> 13.5.1 (web typecheck, 396 web tests and build pass; removed the
Firestore/gRPC advisories). Production tree: 5 advisories (was 9): `zod` (high)
and the `uuid` chain (moderate x4). Both reviewed as unreachable in
`docs/security/advisories.md`; an override of `uuid` to 14 failed to install and
was reverted. CI blocks any other high or critical (`scripts/audit-gate.mjs`).

## U5. Shared rate limits (F-11) - fixed, verified against Redis
`security/store.ts` (memory store and Redis store), `security/guard.ts` now uses
it; `main.ts` picks Redis when `REDIS_URL` is set. Atomic Lua scripts for the
fixed-window counters and the doubling lockout. Verified with a real Redis
(`security/store.redis.test.ts`): two guards on two connections allowed exactly
10 of 30 requests against a limit of 10; a lockout started on one instance
blocked the other; with Redis unreachable each instance fell back to its own
limit (3 of 6).
- **Behaviour to know:** limits become fixed windows in Redis (token buckets in
  memory); in-flight caps stay per instance; a Redis outage degrades to
  per-instance limits rather than refusing traffic.
- Not tested: Redis TLS and passwords (the test Redis was plain and local).

## U6. CI security checks
`.github/workflows/security.yml`: dependency gate + `npm audit signatures`,
Gitleaks over full history (`.gitleaks.toml` allows only three fixture files by
path), Semgrep with `--error`, production-config tests, DB and Redis tests
against service containers, and an image job that builds `Dockerfile.api` and
requires the unsafe-config refusal. `.github/dependabot.yml` for npm, Actions
and Docker. **None of these workflows has run on GitHub**; the equivalent
commands were run locally (Semgrep exit 0, Gitleaks history clean, gate exit 0,
image behaviour verified).

## U7. Docker
`Dockerfile.api`, `.dockerignore`, `docker-compose.example.yml`: built and run
locally; non-root uid 100; no `.env`/secrets in the image; refuses an empty
production environment. Not done: image vulnerability scan, running the full
stack with TLS, a Dockerfile for the web app (static hosting is assumed).

## U8. Solidity contracts (reviewed by reading plus the existing Hardhat tests;
no static analyser, no fuzzing, no deployment, no transactions)
Files: `contracts/src/FrostBoundPurchaseReceipt.sol`,
`contracts/src/FrostBoundRegistry.sol`, `contracts/FrostBoundPaymentRouter.sol`.

| ID | Sev | Contract | Finding |
|---|---|---|---|
| C-01 | Low | Receipt | `recordRefund` (line ~118) does not tie a refund to the purchase it refunds: `playerReference` and `snowflakesRefunded` are not compared with the purchase, because only `recordedAt` is stored. A compromised submitter could emit a refund for the wrong player or amount. Events are documented as "what the server recorded", and the Observatory counts only what the server's own database holds, but anyone reading raw events should not treat refund amounts as proven. Fix: store a hash of `(playerReference, amount)` per purchase and require equality. |
| C-02 | Low | Receipt | `adminDelay` is a constructor argument with no minimum. A deployment with 0 removes the delayed-admin-transfer protection of `AccessControlDefaultAdminRules`. Fix: require e.g. >= 1 day in the constructor or the deploy script. |
| C-03 | Info | Receipt, Registry | If one wallet holds admin, submitter and pauser (documented, current setup), a stolen key can submit receipts, pause and (after the delay) move admin. The roles are separable on chain; use separate accounts when you can. `unpause` is admin-only, `pause` is available to the pauser (and, in the Registry, the submitter): fail-safe. |
| C-04 | Info | Receipt | Replay protection is sound: purchase and refund ids share one `recordedAt` map, so an id cannot be recorded twice or reused as the other kind; a purchase can be refunded once; a refund id cannot be refunded. `purchasedAt`/`refundedAt` are caller-supplied and not bounded by `block.timestamp`. |
| C-05 | Info | Receipt, Registry | No ETH can be received or sent (no payable function, receive or fallback). Batch size capped at 10; checks are all-or-nothing. Pausing blocks every write. |
| C-06 | Info | Registry | `verify` uses OpenZeppelin `MerkleProof`; second-preimage safety depends on leaves being double-hashed by `@openzeppelin/merkle-tree` as `anchoring/merkle.ts` does. A root of nonzero bytes is not otherwise validated. |
| C-07 | Medium if deployed | PaymentRouter | No access control, pause or replay protection: the same `purchaseReference` can be paid repeatedly by anyone, so an off-chain consumer must de-duplicate and must check payer, amount and recipient. The event is emitted after the external call; a malicious treasury contract could re-enter and reorder events (no state is at risk). With the registry pivot (no player wallets) this contract should not be deployed; if it is kept, add a pause and a per-reference one-time-use check, and emit before calling out. |
- Existing Hardhat suites (the `@frostbound/registry` workspace, run by `npm test`; 34 passing, 0 failing on 2026-12-21) cover roles, pause,
  duplicates, refunds and batch limits; I did not add contract tests or change
  contract code (changing it would mean a redeploy).

## U9. Checks run in this round
Lint, Prettier, typecheck, build: pass. Unit tests: 171 (shared contracts package) / 381 + 3
skipped (API, with the Postgres and Redis integration tests enabled) / 396 web,
all pass. Without the two `TEST_*` variables the API suite skips the 10
integration tests. Semgrep: clean. Gitleaks history: clean. `npm audit`: see U4.
Browser end-to-end: see the status line in the final message.

## Unresolved risks (honest list)
1. Neon `statement_timeout` not yet applied; migration 0013 not yet applied on Neon.
2. `NODE_ENV=production` cannot be forced by code outside the Docker image.
3. Web host headers/CSP not deployed; no web Dockerfile.
4. Firebase console restrictions are manual.
5. `zod` high and `uuid` moderate advisories remain (unreachable, documented).
6. Redis fallback weakens limits to per instance during an outage; Redis TLS untested.
7. Contract findings C-01, C-02, C-07 are unfixed by design (redeploy or removal).
8. CI workflows unproven on GitHub; image not vulnerability-scanned.
9. ZAP: one unexplained CORP scanner note from the earlier run; not re-run here.
