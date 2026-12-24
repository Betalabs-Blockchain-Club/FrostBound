# FrostBound environment variable inventory

Names and purposes only. **No values appear here and none should be committed.**
Sensitive = must live only in the host's secret store (Render env / GitHub
Actions secrets), never in the repo, logs or a `VITE_*` variable.

Derived from the code in `apps/api/src`, `apps/web/src` and
`.github/workflows/receipt-tracker.yml`. Where the code and a hosting step
disagree, the code wins. Anything marked **verify** was not exercised against
a real host.

## API (Render Web Service)

| Name                                                                                                    | Purpose                                                                                                 | Req.                   | Sensitive                 | Origin                                                               |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------- | -------------------------------------------------------------------- |
| `NODE_ENV`                                                                                              | `production` turns on the fail-closed config check (`config/production.ts`)                             | yes                    | no                        | set to `production`                                                  |
| `API_PORT`                                                                                              | Port the server binds (the API reads this, **not** Render's `PORT`)                                     | yes                    | no                        | set `10000` on Render                                                |
| `DATABASE_URL`                                                                                          | Neon **direct** connection (migrations, lock connection fallback)                                       | yes                    | **yes**                   | Neon console, Development branch                                     |
| `DATABASE_URL_POOLED`                                                                                   | Neon **pooled** connection for ordinary API traffic                                                     | yes                    | **yes**                   | Neon console                                                         |
| `APP_ORIGIN`                                                                                            | Exact frontend origin for CORS and origin checks                                                        | yes                    | no                        | the Static Site's URL / custom domain                                |
| `AUTH_FIREBASE_PROJECT_ID`                                                                              | Firebase project whose ID tokens are accepted                                                           | yes                    | no                        | Firebase console                                                     |
| `AUTH_ALLOWED_EMAIL_DOMAINS`                                                                            | Exact permitted email domains                                                                           | yes                    | no                        | owner                                                                |
| `AUTH_ALLOWLIST_PATH`                                                                                   | Participant allowlist file path                                                                         | yes                    | no (file is private data) | owner supplies file; **verify** how it ships to Render               |
| `AUTH_ADMIN_EMAILS`                                                                                     | Administrator emails                                                                                    | yes                    | no (PII)                  | owner                                                                |
| `AUTH_DOMAIN_EXCEPTION_EMAILS`                                                                          | Exact addresses (max 10) that skip only the domain test; still need the allowlist; not admins           | no                     | config, not secret        |
| `AUTH_ALLOWLIST_EXEMPT_DOMAINS`                                                                         | Exact domains (max 5, also in the allowed domains) whose verified addresses need no allowlist entry     | no                     | config, not secret        |
| `ALLOW_DEV_AUTH`                                                                                        | Development-only auth bypass. **Must be unset/false in production**; the API refuses to start otherwise | must be absent         | no                        | never set                                                            |
| `FIREBASE_AUTH_EMULATOR_HOST`                                                                           | Local emulator only; must be absent in production                                                       | must be absent         | no                        | never set                                                            |
| `TRUST_PROXY_HOPS`                                                                                      | Number of trusted proxy hops, for correct client IPs and rate limits                                    | yes                    | no                        | 1 behind Render's proxy (**verify**)                                 |
| `REDIS_URL`                                                                                             | Shared rate-limit state; mandatory-shared limiters (chain admin) fail closed without it                 | yes*                   | **yes**                   | a free Redis tier (**verify** one exists for you)                    |
| `RATE_LIMIT_ALLOW_LOCAL`                                                                                | `true` accepts per-instance limits when there is no Redis                                               | alt. to `REDIS_URL`    | no                        | owner decision; weaker, chain-admin routes then return 503           |
| `RECORD_PSEUDONYM_SECRET`                                                                               | Keyed pseudonymisation of stored identifiers                                                            | yes                    | **yes**                   | generate once, keep in the secret store                              |
| `PURCHASE_RECEIPTS_ENABLED`                                                                             | Queue purchase receipts                                                                                 | optional               | no                        | `false` until you approve publishing                                 |
| `PURCHASE_RECEIPT_PUBLISHER_ENABLED`                                                                    | Allow the publisher to broadcast                                                                        | optional               | no                        | keep `false` on the API; the publisher is not run by the web service |
| `PURCHASE_RECEIPT_CONTRACT_ADDRESS`                                                                     | Pinned receipt contract (Amoy)                                                                          | when receipts on       | no                        | existing deployment record                                           |
| `PURCHASE_RECEIPT_CONFIRMATIONS`                                                                        | Confirmation depth (default 5; do not lower)                                                            | optional               | no                        |                                                                      |
| `PURCHASE_RECEIPT_MAX_FEE_PER_GAS_GWEI`, `PURCHASE_RECEIPT_MAX_GAS`, `PURCHASE_RECEIPT_MAX_TX_PER_HOUR` | Publisher spend guards                                                                                  | optional               | no                        |                                                                      |
| `POLYGON_AMOY_CHAIN_ID`                                                                                 | Chain ID check (80002)                                                                                  | optional               | no                        |                                                                      |
| `POLYGON_AMOY_RPC_PRIMARY_SECRET_REF`, `POLYGON_AMOY_RPC_FALLBACK_SECRET_REF`                           | RPC URLs (they embed keys)                                                                              | when chain reads on    | **yes**                   | RPC provider                                                         |
| `RECEIPT_ADMIN_ADDRESS`, `RECEIPT_PUBLISHER_ADDRESS`                                                    | Pinned public addresses for the admin and submitter roles                                               | when receipts on       | no                        | existing deployment record                                           |
| `RECEIPT_PUBLISHER_SIGNER_SECRET_REF`                                                                   | Publisher signing key reference. Never on the web service                                               | tracker/publisher only | **yes**                   | owner                                                                |
| `RECEIPT_LOCK_DATABASE_URL`                                                                             | Direct (non-pooled) URL for advisory locks                                                              | tracker                | **yes**                   | Neon direct URL                                                      |
| `POST_OFFICE_ENABLED`, `KITCHEN_ENABLED`, `COTTAGE_VISITING_ENABLED`                                    | Optional features                                                                                       | optional               | no                        | default off                                                          |
| `CHAIN_INDEXER_ENABLED`                                                                                 | **Must not be `true` in production** (stand-in chain); startup refuses                                  | must be absent/false   | no                        |                                                                      |
| `SECRET_SANTA_ENABLED`                                                                                  | **Must not be `true` in production**; startup refuses                                                   | must be absent/false   | no                        |                                                                      |

## Frontend (Render Static Site, build-time, public by definition)

| Name                                                                                                     | Purpose                                               | Sensitive |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------- |
| `VITE_API_BASE_URL`                                                                                      | API origin                                            | no        |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` | Firebase web config (public identifiers, not secrets) | no        |
| `VITE_DEMO_MODE`, `VITE_ENABLE_SHOWCASE`                                                                 | Demo/showcase switches; must be off in production     | no        |

Rule: nothing sensitive may ever be named `VITE_*`; those values ship in the bundle.

## GitHub Actions (receipt tracker)

| Name                        | Kind                    | Purpose                                                                 |
| --------------------------- | ----------------------- | ----------------------------------------------------------------------- |
| `RECEIPT_TRACKER_ENABLED`   | repository **variable** | Gate: the job runs only when `true` (and only in the pinned repository) |
| `DATABASE_URL_POOLED`       | secret                  | Pooled DB URL                                                           |
| `RECEIPT_LOCK_DATABASE_URL` | secret                  | Direct URL for the advisory lock                                        |
| `POLYGON_AMOY_RPC_URL`      | secret                  | RPC for read-only tracking                                              |

The tracker workflow is read-only against the chain: no signer secret is
referenced anywhere in it.

## Tests only (never set in a deployed environment)

`TEST_DATABASE_URL`, `TEST_REDIS_URL`, `RECEIPTS_TEST_ADMIN_URL`, `STAGING_TEST_ADMIN_URL`.

## Added in the final review

- `GOOGLE_APPLICATION_CREDENTIALS` (API, secret): path to the Firebase service-account file. Production startup fails without it, because staff sign-in checks token revocation. How to deliver a file on Render Free was not verified.
