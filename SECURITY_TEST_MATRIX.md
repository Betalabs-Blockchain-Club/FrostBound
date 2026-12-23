# FrostBound security test matrix

| Area | Check | How | Result |
|---|---|---|---|
| AuthN | Anonymous call to each of 53 protected routes | `access.test.ts` | 401 on all |
| AuthN | Forged, malformed, over-long bearer token | `access.test.ts` | 401 |
| AuthN | Token signature, expiry, issuer, audience, provider, email verified, eligibility | existing `auth/*.test.ts` | pass |
| AuthN | Dev header impersonation with NODE_ENV unset/staging/production | `guard.test.ts` | refused |
| AuthN | Server with no sign-in configured | `guard.test.ts` deny-all | 401 for everyone |
| AuthZ | Player calling 14 staff routes | `access.test.ts` | 403 `STAFF_ROLE_REQUIRED` |
| AuthZ | Moderator calling admin-only routes | `access.test.ts` | 403 |
| AuthZ | Admin claim with no/other address in production | `guard.test.ts` | ignored |
| AuthZ | Revoked staff token | `guard.test.ts` | rejected |
| IDOR | Other player's diary entry, edit and delete | `access.test.ts` | 404, data unchanged |
| IDOR | Body field naming another player | `access.test.ts` | 400 unknown field |
| IDOR | Other player's receipt verification | code review, `receipts/service.ts:143`; route check in `access.test.ts` | owner-only (404) |
| Brute force | Repeated bad tokens from one address | `guard.test.ts`, live probe | 401 x threshold, then 429; valid token also waits |
| Rate limit | 700 requests from one address | live probe | 607 ok, 93 x 429 |
| Rate limit | Public heavy reads | `guard.test.ts` | 429 after 3 (test limit) |
| Rate limit | Per-player writes | `guard.test.ts` | 429 after 3 (test limit) |
| DoS | Slow headers | live probe | 408 after 24 s |
| DoS | 20 KB header | live probe | 431 |
| DoS | Stalled body | live probe | closed after 6 s |
| DoS | Body above 16/64 KB | `guard.test.ts` | 413 |
| DoS | URL above 2048 | `guard.test.ts` | 414 |
| DoS | In-flight caps | `guard.test.ts` | enforced, double release safe |
| DoS | Limiter memory | `guard.test.ts` | bounded |
| SQL | Dynamic query construction | review, injection-shaped id test in `access.test.ts` | parameters only, 400 |
| Errors | Unknown route and malformed path | `access.test.ts` | 404 and 400, no stack |
| Headers | Response headers, HSTS toggle | `guard.test.ts` | present |
| Headers | ZAP baseline against the API | local, passive, rerun after fix | 0 FAIL, 66 PASS, 2 WARN (no-store note; CORP flagged though sent) |
| SAST | Semgrep | 4 rulesets | 1 false positive |
| Secrets | Gitleaks history and tree | docker | none real |
| Deps | `npm audit` | before and after fix | critical removed |
| Web | XSS sinks, storage, links, source maps | grep, build | none found |
| Chain | Key handling, role separation, limits | review | sound; no tx sent |
| Regression | Full suite | `npm test` | 171 + 343 (6 skipped) + 396 pass |
| Not run | Real DDoS, production, Neon server-side limits, contract audit, external pentest | n/a | out of scope or needs access |

## Round 2
| Area | Check | How | Result |
|---|---|---|---|
| Audit | Append-only, chain, purge floor, restart, DB outage | `audit.db.test.ts` on PostgreSQL 16 | 7 pass |
| Config | Each required setting missing, unsafe values, no value printed | `production.test.ts` (24) | pass |
| Config | Real entry point exits 1 in a hostile environment | `startup.test.ts` | pass |
| Limits | Two instances, one limit; shared lockout; Redis outage | `store.redis.test.ts` on Redis 7 | 3 pass |
| Docker | Build, non-root, no secrets, fails closed | local `docker run` | verified |
| SAST | Semgrep `--error` | local | exit 0 |
| Secrets | Gitleaks history with the CI config | local | clean |
| Deps | Gate script | local | exit 0 |
| Contracts | Read-through; Hardhat suite (`@frostbound/registry`) | 34 pass, 0 fail | findings C-01..C-07 |
