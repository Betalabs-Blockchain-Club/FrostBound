# FrostBound staging deployment plan (prepared 2026-12-23, nothing deployed)

Sources: this repository (`Dockerfile.api`, `apps/api/src/config/production.ts`, `.github/workflows/`, `apps/web/public/_headers`), `ENVIRONMENT_VARIABLES.md` (full variable list and meanings), `RENDER_NEON_DEPLOYMENT.md` (Render and Neon limits read on 2026-12-23), and the Cloudflare and Upstash pages read on 2026-12-23 (figures not checked against live dashboards). No credential, URL or ID below is real; every `<...>` is for the owner to supply.

## 1. Architecture and order

| Piece                                    | Where                                                                                    | Why                                                                                                                                                                                                                                                                |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web app (static, 714 files, about 57 MB) | **Cloudflare Pages Free**                                                                | Static asset requests are free and unlimited, which removes the 5 GB Render bandwidth problem. 20,000-file and 25 MiB-per-file limits are far above 714 files and a 4.7 MB largest file. `_headers` is supported and already present (`apps/web/public/_headers`). |
| API (`Dockerfile.api`, port 3001)        | **Render Free web service** (Docker)                                                     | Already containerised; sleeps after 15 min idle, 512 MB, 0.1 CPU.                                                                                                                                                                                                  |
| Database                                 | **Neon** `staging` branch (new, copied from nothing: empty plus migrations 0001 to 0014) | Never point staging at `production` or `Development`.                                                                                                                                                                                                              |
| Shared rate limits                       | **Upstash Redis Free** (`rediss://`) or none (see risk R1)                               | The API needs `REDIS_URL` or `RATE_LIMIT_ALLOW_LOCAL=true`.                                                                                                                                                                                                        |
| Receipt tracker                          | **GitHub Actions** (`receipt-tracker.yml`, tracker only)                                 | Render Free has no background worker; the API also polls every 10 s but only while awake.                                                                                                                                                                          |
| Receipt publisher                        | **Off**                                                                                  | `PURCHASE_RECEIPT_PUBLISHER_ENABLED` stays false until the owner approves testnet publishing.                                                                                                                                                                      |
| Scheduler / worker                       | **None to deploy**                                                                       | The only timers are the in-process receipt polls (`server.ts`, 10 s and 15 s) and the GitHub cron.                                                                                                                                                                 |

Dependency order: (1) Neon staging branch, (2) migrations, (3) Firebase staging project and service account, (4) Redis, (5) Render API with env and health check, (6) Cloudflare Pages build with `VITE_API_BASE_URL` pointing at the API, (7) set the API's `APP_ORIGIN` to the Pages origin and add that domain to Firebase authorised domains, (8) GitHub variables and secrets, (9) validation. Steps 5 and 7 depend on each other (the API needs the web origin, the web needs the API URL): create the Pages project first to get its `*.pages.dev` origin, then the API.

## 2. Service setup

### Neon (free: 100 CU-hours, 1 GB storage, scale-to-zero after 5 min, 5 GB egress)

1. Console, project `frostbound`, Branches, create `staging`. Choice for the owner: parent (empty schema is safest; a copy of `production` would copy real player data and needs approval).
2. Copy two connection strings: **pooled** (host contains `-pooler`) and **direct**. Both are secrets.
3. Migrations, run from a trusted machine so the API never needs write DDL rights at boot: `DATABASE_URL=<direct staging string> npm run db:migrate --workspace @frostbound/api` (applies `apps/api/migrations/0001` to `0014` in order and records them in `schema_migrations`; first check that table on the branch). Because `loadRootEnv()` reads a root `.env` without overriding variables already set, the explicit variable wins, but run it from a clean checkout without `.env` to be sure. Alternative inside the image: `node apps/api/dist/db/migrate.js` (the file exists in the build; Render Free has no shell or pre-deploy command, so this is only for a one-off job).
4. Variables: `DATABASE_URL_POOLED` (API, secret), `RECEIPT_LOCK_DATABASE_URL` (GitHub secret, direct or session-mode string; the tracker lock needs a session-level advisory lock, which transaction pooling does not keep). Health: `GET /health/ready` on the API queries the database.
5. Charges: none on Free; compute beyond 100 CU-hours is not billed on Free but suspends compute.

### Firebase (Auth, Google sign-in only)

1. Create a separate **staging** Firebase project (do not reuse a future production project).
2. Authentication, Sign-in method: enable Google. Settings, Authorized domains: add the Pages origin host (and the custom domain if used). Remove nothing else.
3. Web app config gives public values: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` (public by design; embedded in the web bundle at build time).
4. Project settings, Service accounts, generate a private key: a JSON **secret**. `AUTH_FIREBASE_PROJECT_ID` (must equal `VITE_FIREBASE_PROJECT_ID`) and `GOOGLE_APPLICATION_CREDENTIALS` (a file path) are required. Open item R2: how to deliver a file on Render Free (a Render **Secret File**, mounted at `/etc/secrets/<name>`, is the likely route but was not verified here).
5. Access control: `AUTH_ADMIN_EMAILS` (admin accounts); **`AUTH_ALLOWED_EMAIL_DOMAINS` and `AUTH_ALLOWLIST_PATH` are both required** (corrected in `STAGING_SETUP_GUIDE.md`). `FIREBASE_AUTH_EMULATOR_HOST` and `ALLOW_DEV_AUTH` must be unset in staging; the API refuses to start otherwise.
6. Charges: Spark plan covers Google sign-in; no card needed.

### Redis (Upstash Free: 500K commands/month, 250 MB, 10 GB bandwidth, 1 database)

1. Create one database in the region nearest the Render region; copy the `rediss://` endpoint (secret). TLS is mandatory in the app (`production.ts` rejects non-TLS); that Upstash's endpoint supports `rediss://` on Free was not stated on the page and must be confirmed in the console.
2. `REDIS_URL` on the API.
3. **R1 (high):** each rate-limited request runs at least one Redis `EVAL` (`security/store.ts`), so 500K commands is roughly 250K to 500K requests a month, which a few hundred active players can exceed in days, and the store fails closed. Measure commands used after the staging smoke test (Upstash console) before trusting this tier. Single-instance fallback: `RATE_LIMIT_ALLOW_LOCAL=true` with no `REDIS_URL` (limits then reset when the instance sleeps and are per instance); decide after measuring.

### Render (Free web service)

Dashboard values (no `render.yaml` exists, and none was written because the blueprint schema was not verified here):

| Setting                   | Value                                                                      |
| ------------------------- | -------------------------------------------------------------------------- |
| Type / runtime            | Web Service, Docker                                                        |
| Repository, branch        | `Betalabs-Blockchain-Club/FrostBound`, the release branch (owner decides)  |
| Dockerfile path / context | `./Dockerfile.api` / repository root                                       |
| Start command             | image default: `node apps/api/dist/main.js`                                |
| Health check path         | `/health` (liveness only; `/health/ready` queries Neon and keeps it awake) |
| Region                    | same as Neon and Redis (owner picks)                                       |
| Auto-deploy               | Off for staging until approved                                             |

Environment (see `ENVIRONMENT_VARIABLES.md` for every name and meaning). Secrets: `DATABASE_URL_POOLED`, `REDIS_URL`, Firebase service-account file, RPC secret refs. Public config: `NODE_ENV=production`, `API_PORT` (3001 default), `APP_ORIGIN` (the exact Pages origin, https, no trailing slash; the API's CORS echoes only this), `TRUST_PROXY_HOPS` (Render sits behind one proxy; the right number must be confirmed from the real `X-Forwarded-For` chain in staging, because a wrong value either merges all players into one rate-limit bucket or lets clients spoof their IP), `AUTH_FIREBASE_PROJECT_ID`, admin and domain lists, `POLYGON_AMOY_CHAIN_ID=80002`, and `PURCHASE_RECEIPTS_ENABLED=false`, `PURCHASE_RECEIPT_PUBLISHER_ENABLED=false`. Limits: 750 instance-hours a month, sleeps after 15 min (cold start of tens of seconds, in-flight timers paused), outbound bandwidth 5 GB on the Hobby workspace.

### Cloudflare Pages (Free)

1. Dashboard, Workers & Pages, Create, Pages, connect the repository (or direct upload of a local build, which avoids granting repository access).
2. Build command: `npm ci && npm run build --workspace @frostbound/contracts && npm run build --workspace @frostbound/web`. Output directory: `apps/web/dist`. Root: repository root. Node 22 (set `NODE_VERSION=22`). Free: 500 builds a month, 20-minute timeout.
3. Build-time variables (all public): `VITE_API_BASE_URL=<API origin>`, the four `VITE_FIREBASE_*`. `VITE_DEMO_MODE` must be unset (the build refuses it).
4. Headers: `_headers` ships in the build (100 rule limit; we use 2). Pages serves gzip or brotli "whenever possible"; whether that covers `.glb` and `.mp3` is **not stated**, so verify after the first deploy with `curl -sI -H 'Accept-Encoding: br,gzip' <url>/assets/polyfork-opt/.../scene.glb` and read `content-encoding`. Caching: `index.html` always revalidates; Pages' default one-week edge TTL applies to the rest. Optional later rule: `/assets/*` with `Cache-Control: public, max-age=31536000, immutable`, but only the hashed Vite files are safe for that (models and audio have stable names), so it was **not** added.
5. Single-page routing: Pages serves `index.html` for unknown paths when there is no `404.html`; confirm by loading a deep link.
6. Domain: `*.pages.dev` is enough for staging. A custom domain needs DNS control (owner), then updates to `APP_ORIGIN` and Firebase authorised domains.
7. Bandwidth consequence: static downloads (about 7 to 11 MB a first visit) are no longer billed against Render; only API JSON is. Cloudflare's own terms on very large traffic were not checked.

### Polygon Amoy (testnet only)

Chain id 80002. Needed: an RPC provider account (owner), `POLYGON_AMOY_RPC_PRIMARY_SECRET_REF` (secret, API) and `POLYGON_AMOY_RPC_URL` (GitHub secret for the tracker), the receipt contract address `PURCHASE_RECEIPT_CONTRACT_ADDRESS` (public; requires the owner to deploy the contract, which this work does not do), `RECEIPT_PUBLISHER_ADDRESS` and `RECEIPT_PUBLISHER_SIGNER_SECRET_REF` (signer is a secret and must match the address; a funded **test** wallet, owner-created, never a mainnet key). Staging keeps publishing off; enabling it is a separate approval. Testnet gas is free from faucets.

### GitHub Actions

- `receipt-tracker.yml` (cron `7,22,37,52 * * * *`, tracker only) runs only when repository variable `RECEIPT_TRACKER_ENABLED` is `true` and the repository is `Betalabs-Blockchain-Club/FrostBound`. Secrets (by name): `DATABASE_URL_POOLED`, `RECEIPT_LOCK_DATABASE_URL`, `POLYGON_AMOY_RPC_URL`. For staging use the **staging** branch strings, never production ones.
- Cost: a private repository on Free gets $12 of included compute; every 15 minutes is about $17.28 a month, hourly about $4.32. Public repositories are free. Leave the variable unset until staging validation, then choose the schedule.
- `ci.yml` (including the new `api-database` job) and `security.yml` run on push or pull request; their first real run happens when the owner pushes.

### DNS / custom domain

Not required for staging. For production: one domain, `app.<domain>` to Pages and `api.<domain>` to Render (custom domains on Render Free are supported but not verified here); update `APP_ORIGIN`, Firebase authorised domains and `VITE_API_BASE_URL`.

## 3. Staging validation procedure (run only after approval; test accounts and testnet only)

1. Health: `/health` 200; `/health/ready` 200 (database); `/v1/me` without a token 401.
2. Sign-in with a staging Google test account; `/v1/me` 200; sign out and back in; second account shares no data.
3. Migrations: `schema_migrations` lists 0001 to 0014.
4. Redis: rate limit trips at its limit from two IPs separately; kill-switch check by pointing at a bad URL on a throwaway deploy (fail-closed expected); read Upstash command count.
5. Gameplay: load the village on desktop and phone, all four stages, shops, a purchase (Snowflakes only), inventory.
6. Moderation, Secret Santa (migration 0014), admin audit rows written.
7. Receipts: purchases enqueue rows with publishing off; with the owner's separate approval, enable publishing against Amoy with a test wallet and watch the tracker confirm via the workflow.
8. Sleep and wake: idle 20 minutes, first request time, tracker run recovers stranded rows.
9. Compression, caching, deep link, CORS preflight from the Pages origin, response headers.
10. Logs: Render log stream shows no secrets, no stack traces to clients, structured errors.

## 4. Cost estimate (staging)

Render Free $0, Neon Free $0, Cloudflare Pages Free $0, Firebase Spark $0, Upstash Free $0, Amoy $0, GitHub $0 if public or hourly cron on private (about $4.32 of the $12 included), domain optional (about $10 to $15 a year, not free). **$0 a month is achievable only if** Upstash's 500K commands hold (R1), the tracker is hourly or the repository is public, and Neon stays inside 100 CU-hours. Production at 1,600 users remains unproven (see `RELEASE_READINESS.md` section 7).

## 5. Status and blockers

| Item                                                                                                                                                   | State                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Architecture, order, commands, variable classes                                                                                                        | prepared (this document)                                  |
| Neon staging branch, Firebase project and key, Upstash database, RPC account, test wallet, Render service, Pages project, GitHub variables and secrets | **awaiting the owner**: dashboard actions and credentials |
| R1 Upstash command budget                                                                                                                              | open; measure                                             |
| R2 service-account file on Render Free                                                                                                                 | open; verify Secret Files                                 |
| R3 `TRUST_PROXY_HOPS` value                                                                                                                            | open; confirm in staging                                  |
| R4 compression of `.glb` and `.mp3` on Pages                                                                                                           | open; verify with `curl -I`                               |
| R5 contract deployment for receipts                                                                                                                    | owner decision; not done here                             |
| Nothing deployed, committed or pushed; no charges incurred                                                                                             |                                                           |
