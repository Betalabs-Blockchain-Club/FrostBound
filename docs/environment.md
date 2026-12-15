# Environment configuration

Taken from the code, not older lists. **Status** is the root `.env` on
2026-12-14 and will go stale. No values of secrets appear here.

One root `.env` serves both apps: the API loads it with `--env-file`, Vite with
`envDir`. `VITE_*` values are **public** (compiled into the browser bundle);
everything else is private to the server. Restart after any change.

- **Req:** Y = needed to run and sign in; N = optional; C = only for that feature.
- **Status:** OK = set and checked; Set = present, not checked against a live
  service; Empty / Missing; Off = flag is `false`.

## 1. Application and server

| Variable     | Req       | Purpose (feature)                                         | Source       | Example                    | Exposure | Status             |
| ------------ | --------- | --------------------------------------------------------- | ------------ | -------------------------- | -------- | ------------------ |
| `NODE_ENV`   | Y in prod | `production` requires auth and disables dev headers       | you          | `production`               | private  | OK (`development`) |
| `API_PORT`   | N         | API port, default 3001                                    | you          | `3001`                     | private  | OK                 |
| `APP_ORIGIN` | Y         | The one web origin allowed by CORS; wallet message domain | your web URL | `https://play.example.org` | private  | OK (localhost)     |

## 2. Frontend and API URLs

| Variable               | Req                           | Purpose                               | Source       | Example                   | Exposure | Status         |
| ---------------------- | ----------------------------- | ------------------------------------- | ------------ | ------------------------- | -------- | -------------- |
| `VITE_API_BASE_URL`    | Y if API is on another origin | Where the web app sends requests      | your API URL | `https://api.example.org` | public   | OK (localhost) |
| `VITE_DEMO_MODE`       | N                             | Fake data, dev server only            | you          | `false`                   | public   | OK (`false`)   |
| `VITE_ENABLE_SHOWCASE` | N                             | Shows the showcase screen outside dev | you          | unset                     | public   | Missing (fine) |

`BASE_URL` and `DEV` are supplied by Vite; do not set them. `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` (optional, browser tests) names a Chromium for Playwright. `.env.example` mirrors this file one for one, with commented-out lines for unset optional variables.

## 3. Database

| Variable              | Req           | Purpose                                                                      | Source              | Example                                                     | Exposure | Status                           |
| --------------------- | ------------- | ---------------------------------------------------------------------------- | ------------------- | ----------------------------------------------------------- | -------- | -------------------------------- |
| `DATABASE_URL_POOLED` | Y             | Runtime queries                                                              | Neon, pooled string | `postgresql://USER:PASS@HOST-pooler/DB?sslmode=verify-full` | private  | OK, connects, all tables present |
| `DATABASE_URL`        | C: migrations | `npm run db:migrate --workspace @frostbound/api`                             | Neon, direct string | as above, no `-pooler`                                      | private  | OK, connects                     |
| `TEST_DATABASE_URL`   | N: tests only | A scratch Postgres server tests may create and drop databases on; never Neon | you                 | `postgresql://USER:PASS@localhost:5432/postgres`            | private  | Unset (fine)                     |

## 4. Firebase and Google Sign-In

| Variable                      | Req           | Purpose                         | Source                    | Example                      | Exposure | Status            |
| ----------------------------- | ------------- | ------------------------------- | ------------------------- | ---------------------------- | -------- | ----------------- |
| `AUTH_FIREBASE_PROJECT_ID`    | Y             | Verifies ID tokens              | Firebase project settings | `my-project`                 | private  | OK, matches web   |
| `VITE_FIREBASE_PROJECT_ID`    | Y             | Web sign-in                     | same                      | `my-project`                 | public   | OK                |
| `VITE_FIREBASE_API_KEY`       | Y             | Web sign-in                     | Firebase web app config   | `AIza...`                    | public   | Set               |
| `VITE_FIREBASE_AUTH_DOMAIN`   | Y             | Sign-in popup                   | same                      | `my-project.firebaseapp.com` | public   | OK                |
| `VITE_FIREBASE_APP_ID`        | Y             | Web app identity                | same                      | `1:123:web:abc`              | public   | Set               |
| `FIREBASE_AUTH_EMULATOR_HOST` | must be unset | The API refuses to start if set | none                      | unset                        | private  | Missing (correct) |

Console, not checkable from here: Google provider enabled; your web domain
under Authentication, Authorized domains; OAuth consent screen.

## 5. Allowlist and eligibility

| Variable                     | Req | Purpose                                                                              | Source | Example                                   | Exposure | Status                                |
| ---------------------------- | --- | ------------------------------------------------------------------------------------ | ------ | ----------------------------------------- | -------- | ------------------------------------- |
| `AUTH_ALLOWED_EMAIL_DOMAINS` | Y   | Allowed email domains                                                                | you    | `college.edu`                             | private  | OK                                    |
| `AUTH_ALLOWLIST_PATH`        | Y   | File of exact addresses, one per line                                                | you    | `../../secrets/participant-allowlist.txt` | private  | OK, 2 entries, all in allowed domains |
| `AUTH_ADMIN_EMAILS`          | N   | The only address(es) whose `admin` claim counts; others are ignored (see `admin.md`) | you    | `admin@your-college.edu`                  | private  | Set                                   |

Relative paths resolve from `apps/api`.

## 6. Blockchain: Polygon Amoy and purchase receipts

Account 1 (the administrator's MetaMask) works in the browser and has no
setting. Account 2 (the automated publisher, `SUBMITTER_ROLE` only) is reached
by a key _reference_; no variable holds a key itself. See
[`purchase-receipts.md`](purchase-receipts.md) and
[`amoy-deployment-checklist.md`](amoy-deployment-checklist.md).

| Variable                                | Req | Purpose                                                                                                                                                                                                          | Exposure |
| --------------------------------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `PURCHASE_RECEIPTS_ENABLED`             | N   | Write a receipt row with every Snowflake purchase (default `false`)                                                                                                                                              | private  |
| `POLYGON_AMOY_RPC_PRIMARY_SECRET_REF`   | C   | Read-only Amoy RPC: a URL, `env:NAME` or `file:path`                                                                                                                                                             | private  |
| `POLYGON_AMOY_RPC_FALLBACK_SECRET_REF`  | N   | Optional second read-only RPC                                                                                                                                                                                    | private  |
| `POLYGON_AMOY_CHAIN_ID`                 | N   | Only `80002` is accepted                                                                                                                                                                                         | private  |
| `PURCHASE_RECEIPT_CONTRACT_ADDRESS`     | N   | Pin the contract; otherwise the deployment saved from the admin Chain page is used                                                                                                                               | private  |
| `PURCHASE_RECEIPT_CONFIRMATIONS`        | N   | Blocks before "confirmed" (default 5)                                                                                                                                                                            | private  |
| `RECEIPT_ADMIN_ADDRESS`                 | C   | Account 1, the only wallet that may deploy (`0xA23FE5d918bFbab298d4BDDA7f5Fcdb625091566`); must differ from the publisher                                                                                        | private  |
| `RECEIPT_PUBLISHER_ADDRESS`             | N   | Account 2's public address (`0x521345A470064991f6f028fb6De413f5f81C5094`); the key must match it                                                                                                                 | private  |
| `PURCHASE_RECEIPT_MAX_FEE_PER_GAS_GWEI` | N   | Publisher will not sign above this fee (default 150)                                                                                                                                                             | private  |
| `PURCHASE_RECEIPT_MAX_GAS`              | N   | Publisher gas-limit ceiling (default 600000)                                                                                                                                                                     | private  |
| `PURCHASE_RECEIPT_MAX_TX_PER_HOUR`      | N   | Publisher transactions per rolling hour (default 60)                                                                                                                                                             | private  |
| `PURCHASE_RECEIPT_PUBLISHER_ENABLED`    | N   | Publish pending receipts automatically from account 2 (default `false`)                                                                                                                                          | private  |
| `RECEIPT_PUBLISHER_SIGNER_SECRET_REF`   | C   | Account 2's key as `age-file:/path/key.age` (age-encrypted, identity at `~/.config/frostbound/age-identity.txt`; needs `RECEIPT_PUBLISHER_ADDRESS`), `file:/path` or `env:NAME`; needed when the publisher is on | private  |
| `RECORD_PSEUDONYM_SECRET`               | C   | HMAC secret for anonymous references; 32+ random bytes; never change it once receipts exist, and back it up. Not a wallet key                                                                                    | private  |

`C` = needed when receipts are on. The player-facing currency is Snowflakes;
there is no POL checkout, starter funding, treasury, Privy or gas sponsorship.

## 7. Chain indexer (Observatory)

| Variable                | Req | Purpose                                                                 | Status |
| ----------------------- | --- | ----------------------------------------------------------------------- | ------ |
| `CHAIN_INDEXER_ENABLED` | N   | Feeds the Observatory screen from a **mock** RPC client, so keep it off | Off    |

## 8. Game features

`POST_OFFICE_ENABLED`, `SECRET_SANTA_ENABLED`, `KITCHEN_ENABLED`,
`COTTAGE_VISITING_ENABLED`: optional, private, default off, all currently off.
The admin dashboard can override each one.

## 9. Email, notifications, integrations

None. The code reads no email, push, analytics or error-reporting variables.

## 10. Deployment and CI

- No Dockerfile or hosting config is in the repository.
- CI (`.github/workflows/ci.yml`, Node 22) needs no secrets.
- `npm run build` compiles both apps. There is no API `start` script; `node
apps/api/dist/main.js` with variables from the host is untested.
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`: local browser tests only.
- `VITE_*` values are fixed at build time; set them before building the web.
