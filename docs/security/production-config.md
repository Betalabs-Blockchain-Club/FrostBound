# Production configuration

The server refuses to start in production if any rule marked **enforced** is
broken (`apps/api/src/config/production.ts`, called first thing in
`apps/api/src/main.ts`; tests in `config/production.test.ts` and
`config/startup.test.ts`). It names the variable, never the value. Items marked
**manual** cannot be checked by code and are on the go-live list.

## Environment variables
| Variable | Production rule | |
|---|---|---|
| `NODE_ENV` | `production`. Anything else turns the unsafe-default guards off (they key on it); `development`/`test` enables the dev sign-in stand-in only when sign-in is not configured | enforced by deploy; see below |
| `ALLOW_DEV_AUTH` | unset | enforced |
| `VITE_DEMO_MODE` | not `true` (the web build also refuses it) | enforced |
| `FIREBASE_AUTH_EMULATOR_HOST` | unset | enforced (also in `auth/config.ts`) |
| `CHAIN_INDEXER_ENABLED` | not `true` (stand-in chain) | enforced |
| `APP_ORIGIN` | one `https://` origin, no path, wildcard, trailing slash or local host | enforced |
| `TRUST_PROXY_HOPS` | set explicitly to the number of proxies (`0` if none) | enforced |
| `AUTH_FIREBASE_PROJECT_ID`, `AUTH_ALLOWED_EMAIL_DOMAINS`, `AUTH_ALLOWLIST_PATH` | all set | enforced |
| `GOOGLE_APPLICATION_CREDENTIALS` | path to the Firebase service-account file for the same project; without it staff (admin) sign-in is refused, because the revocation check needs it | enforced |
| `AUTH_ADMIN_EMAILS` | set; with none, no admin exists in production | enforced |
| `DATABASE_URL_POOLED` | `sslmode=require` or stricter, not a local host | enforced |
| `DATABASE_URL` | direct string, used only by migrations, never by the running API | manual |
| `REDIS_URL` | `rediss://` with a password, not local; or `RATE_LIMIT_ALLOW_LOCAL=true` for a single instance | enforced |
| `PURCHASE_RECEIPTS_ENABLED` | left as you have set it; when `true`: RPC ref, pseudonym secret, admin address and contract address required | enforced |
| `POLYGON_AMOY_CHAIN_ID` | `80002` if set | enforced |
| `*_SECRET_REF`, `RECORD_PSEUDONYM_SECRET` | `env:`, `file:` or `age-file:` reference; a raw key or URL is refused | enforced |
| `RECEIPT_PUBLISHER_SIGNER_SECRET_REF` | `age-file:` when the automatic publisher is on | enforced |
| `API_PORT`, `PURCHASE_RECEIPT_*` limits, `*_ENABLED` feature flags | no safety impact | n/a |
| `VITE_FIREBASE_*`, `VITE_API_BASE_URL` | public by design | n/a |

`NODE_ENV` is the one variable the code cannot fail closed on, because a missing
value is indistinguishable from a development machine. The Dockerfile sets
`NODE_ENV=production` itself, so the container route cannot forget it.

## Sign-in, CORS, cookies
- Sign-in is Firebase ID tokens in an `Authorization: Bearer` header. The API
  sets **no cookies**, so there is no cookie flag to configure and no CSRF
  surface. Do not add cookie auth without CSRF tokens and `SameSite=Lax` or stricter.
- CORS allows exactly `APP_ORIGIN` (the configured value is what is sent back),
  methods GET/POST/PATCH/PUT/DELETE, headers `authorization, content-type,
  x-request-id`, no credentials mode.
- **Firebase (manual, Google Cloud console):** restrict the browser API key to
  HTTP referrers = the production origin and to the Identity Toolkit and Secure
  Token APIs only; enable only the Google provider; list only the production
  and staging domains under Authentication > Settings > Authorized domains;
  keep email enumeration protection on; consider App Check.

## Headers
- **API:** nosniff, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `default-src 'none'` CSP, COOP, CORP `same-site`, `no-store`, HSTS in
  production (`security/guard.ts`).
- **Web host (manual):** see the CSP and header list in
  `SECURITY_AUDIT_REPORT.md` section 7; start in Report-Only. HSTS belongs on
  both hosts once HTTPS works: `max-age=31536000; includeSubDomains` (add
  `preload` only after you are sure).

## Redis
Shared rate limits (`security/store.ts`). Run it private (never published to the
internet), with `requirepass`, TLS (`rediss://`), `maxmemory` with
`volatile-ttl` (all keys carry a TTL), no persistence needed. If Redis is down
each instance counts locally, so limits degrade to per-instance and a warning is
logged once a minute; nothing locks players out. `docker-compose.example.yml`
shows the intended shape.

## PostgreSQL
`sslmode=require` enforced for the pooled URL. Server-side timeouts, role
separation and the audit-log grants: `neon-hardening.md`. Migrations:
`npm run db:migrate --workspace @frostbound/api` with the direct URL.

## Docker
`Dockerfile.api`: multi-stage, production dependencies only, runs as an
unprivileged user, `tini` as init, healthcheck, no `.env` or secrets copied
(`.dockerignore`). Run with `--read-only --cap-drop ALL
--security-opt no-new-privileges` (compose example does). Verified: the image
builds, runs as uid 100, contains no env or secrets files, and with an empty
environment exits with the configuration error.
