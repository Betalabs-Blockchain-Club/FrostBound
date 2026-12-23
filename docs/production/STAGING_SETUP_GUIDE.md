# FrostBound staging setup guide (dashboard steps; nothing here has been executed)

Follow one service at a time and finish its verification checklist before the next. **Secrets go straight into provider dashboards or your own shell, never into chat, Git, screenshots or logs.** Fields marked `<...>` are values you supply. Dashboard labels are written from memory of each product and may differ slightly; where the code or a page was read, it says so. Order: 1 Neon, 2 Firebase, 3 Upstash, 4 Cloudflare Pages (create only), 5 Render, 6 back to Firebase and Pages (final URLs), 7 GitHub.

## Facts checked against the code

- Sign-in is Google popup only (`apps/web/src/auth/firebaseAuthClient.ts`, `signInWithPopup`, `prompt=select_account`). The API accepts only tokens whose `firebase.sign_in_provider` is `google.com` (`apps/api/src/auth/tokens.ts`). Bearer tokens are sent in a header; there are no cookies, so cross-origin web and API work with CORS alone.
- **All three** of `AUTH_FIREBASE_PROJECT_ID`, `AUTH_ALLOWED_EMAIL_DOMAINS` and `AUTH_ALLOWLIST_PATH` are required (`auth/config.ts`); the earlier plan said "or" and was wrong. The allowlist is a text file, one email per line, `#` comments allowed, read from disk at start.
- In production `GOOGLE_APPLICATION_CREDENTIALS` is required (`config/production.ts`): staff sign-in checks token revocation and needs a service account. Ordinary player tokens are verified with the project id only.
- `FIREBASE_AUTH_EMULATOR_HOST` must be unset (the API refuses to start). `AUTH_ADMIN_EMAILS` is **required in production** (`config/production.ts`): comma-separated valid addresses, trimmed and lowercased; an admin also needs a verified email and the `frostbound_roles` admin claim. `AUTH_DOMAIN_EXCEPTION_EMAILS` (optional, at most 10 exact addresses, no wildcards) lets a named address skip only the domain test; it must still be on the allowlist, and it grants no admin rights.
- Do not add `Cross-Origin-Opener-Policy: same-origin` to `_headers`: it would break the sign-in popup. The current `_headers` does not set it.

## 1. Neon (staging database)

Never select the `production` or `Development` branch for any step below.

1. Console, project `frostbound`, **Branches**, **Create branch**. Name `staging`. Parent: `production`. If the dialog offers a **schema-only** option, pick it (copies tables, no rows). Otherwise create it and then use step 5.
2. Open the new branch, **Connect**. Copy the **pooled** string (host contains `-pooler`) and the **direct** string (role and database as shown). Store both in a password manager. Do not paste them anywhere else.
3. In your own terminal set them as shell variables without echoing: `read -rs STAGING_DB_DIRECT; export STAGING_DB_DIRECT` (type the direct string, Enter), likewise `STAGING_DB_POOLED`.
4. Prove they point at staging before touching anything: `node -e "console.log(new URL(process.env.STAGING_DB_DIRECT).hostname)"` prints the endpoint host. Compare it, in the Neon console, with the host shown for the `staging` branch and confirm it is not the host shown for `production` or `Development`.
5. Only if the branch was created with data: in the Neon **SQL Editor**, select branch `staging` (check the branch name shown above the editor), run `SELECT count(*) FROM players;`. If it is not 0 and you were not expecting copied data, run `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` on **staging only**, then re-run the count.
6. Migrate with the production image so no `.env` is in reach (the repository root has a real `.env` that `migrate.ts` would otherwise read for any unset variable; variables already set win, tested). From the repository root: `docker build -f Dockerfile.api -t frostbound-api-staging .` then `docker run --rm -e DATABASE_URL="${STAGING_DB_DIRECT:?STAGING_DB_DIRECT is not set}" frostbound-api-staging node apps/api/dist/db/migrate.js`. Expected output: `Applied migration 0001_...` to `0014_...` (fewer if the branch already had some). The `:?` stops the command if the variable is unset. Never use `npm run db:migrate` for this.
7. Variables to keep for later: pooled string becomes the Render secret `DATABASE_URL_POOLED`; the direct string becomes the GitHub environment secret `RECEIPT_LOCK_DATABASE_URL` (the tracker holds a session-level advisory lock that transaction pooling cannot keep).
   **Free limits and charges:** 100 CU-hours a month, 1 GB storage, scale to zero after 5 minutes, 5 GB egress; no charge on Free.
   **Verification:** (a) endpoint host differs from `production` and `Development`; (b) SQL Editor on `staging`: `SELECT version FROM schema_migrations ORDER BY version;` shows 14 rows ending `0014_...`; (c) `SELECT count(*) FROM players;` is 0; (d) the other two branches are unchanged (compare their row counts you noted before, or their last-activity time in the console); (e) `docker rm`/`docker rmi frostbound-api-staging` when finished.

## 2. Firebase (authentication)

1. Console, **Add project**, name `frostbound-staging`. Analytics not needed.
2. **Build, Authentication, Get started, Sign-in method**: enable **Google** only; choose your support email. Leave Email/Password and everything else off.
3. **Project settings, General, Your apps, Web app (`</>`)**: register `frostbound-staging-web`; do not enable Hosting. Copy the config values: `apiKey`, `authDomain`, `projectId`, `appId`. These four are **public** (they are compiled into the web bundle).
4. **Authentication, Settings, Authorized domains**: keep `localhost` and the default Firebase domains; add the Pages host (`<project>.pages.dev`, known in step 4 below) only; do not add wildcards.
5. **Project settings, Service accounts, Generate new private key**: a JSON file, a **secret**. Keep it on your machine only; it will be uploaded to Render as a Secret File and never committed. Name it `firebase-service-account.json`.
6. Prepare `participants.txt` (staging test accounts, one email per line; this is personal data, so it is a Render Secret File too, not Git). Decide `AUTH_ALLOWED_EMAIL_DOMAINS` (comma-separated domains, e.g. `<college-domain>`; if your test Google accounts use another domain, include it) and `AUTH_ADMIN_EMAILS` (your admin test account).
   **Values:** public: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`. Secret: service-account JSON. Config (not secret): `AUTH_FIREBASE_PROJECT_ID` (same as `projectId`), the domain and admin lists.
   **Free limits and charges:** Spark plan, Google sign-in has no charge; the Identity Platform upgrade is paid and must not be accepted.
   **Verification:** (a) only Google is enabled; (b) `projectId` identical in `VITE_FIREBASE_PROJECT_ID` and `AUTH_FIREBASE_PROJECT_ID`; (c) key file is outside the repository (`git status` does not show it); (d) authorised domains list contains no wildcard and, after step 4, exactly the Pages host.

## 3. Upstash (Redis)

1. Console, **Create database**, name `frostbound-staging`, type Regional, region closest to the Render region (choose that first), **Free** plan, TLS/SSL on if offered, eviction off.
2. Copy the connection URL of the form `rediss://default:<password>@<host>:<port>` (the code needs the TLS scheme `rediss://`; `production.ts` rejects `redis://`). Use the TCP endpoint, not the REST URL or REST token. This URL is a **secret**: it becomes Render's `REDIS_URL`.
3. Confirm in the Upstash console that the endpoint supports TLS on the Free plan (the pricing page did not say).
   **Free limits:** 500K commands a month, 250 MB, 10 GB bandwidth, 1 database; charges: none unless you move to pay-as-you-go. **Risk R1:** every rate-limited request runs at least one command and the store fails closed, so note the command counter before and after the staging smoke test. If it will not fit, the fallback is no `REDIS_URL` and `RATE_LIMIT_ALLOW_LOCAL=true` (single instance, limits reset when the service sleeps).
   **Verification:** (a) URL starts with `rediss://`; (b) after Render is up, `GET /health/ready` is 200 and the Upstash command counter moves when you call a rate-limited route; (c) no REST token is used anywhere.

## 4. Cloudflare Pages (create the project; do not deploy)

1. **Workers & Pages, Create, Pages**. Two ways: connect Git (requires the code to be committed and pushed, which is not approved yet) or **Direct Upload** of a build you make locally (no repository access, no push). Choose Direct Upload for staging unless you prefer Git later. The project name decides the host `<name>.pages.dev`.
2. Settings if using Git: Production branch `<release branch>`; Framework preset **None**; Root directory `/` (blank); Build command `npm ci && npm run build --workspace @frostbound/contracts && npm run build --workspace @frostbound/web`; Build output directory `apps/web/dist`.
3. **Variables and Secrets** (Production, and Preview if enabled), all public build-time: `NODE_VERSION=22`, `VITE_API_BASE_URL=https://<render-service>.onrender.com` (set after step 5; no trailing slash), `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`. Leave `VITE_DEMO_MODE` and `VITE_ENABLE_SHOWCASE` unset (the build refuses demo mode).
4. Turn off automatic preview deployments for non-production branches.
5. Direct Upload build (when approved): same variables exported in your shell, then the build command above; upload the folder `apps/web/dist`. `_headers` is inside it.
   **Free limits:** unlimited static requests, 500 builds a month, 20,000 files, 25 MiB a file; Functions are not used (100,000 requests a day cap would apply). Charges: none.
   **Verification (after the first deploy, later):** `curl -sI -H 'Accept-Encoding: br,gzip' https://<host>/assets/polyfork-opt/kit-christmas-village-fbc27a/scene.glb` shows `content-encoding` (risk R4); `curl -sI https://<host>/` shows `cache-control: public, max-age=0, must-revalidate` and `x-content-type-options: nosniff`; a deep link such as `/village` returns the app; no `cross-origin-opener-policy` header.

## 5. Render (API)

1. **New, Web Service**, source: connect the repository (needs push; not approved) **or** deploy a prebuilt public/private image from a registry (not yet set up). Until a push is approved this step stays prepared only.
2. Settings: Name `frostbound-api-staging`; Language **Docker**; Branch `<release branch>`; Region same as Neon and Upstash; Dockerfile path `./Dockerfile.api`; Docker build context `.`; **Instance type: Free**; leave Docker command blank (image default `node apps/api/dist/main.js`); **Health check path `/health`**; Auto-Deploy **Off**.
3. Environment variables (plain): `AUTH_DOMAIN_EXCEPTION_EMAILS=<your test Gmail, only if needed>`, `NODE_ENV=production`, `API_PORT=10000`, `APP_ORIGIN=https://<pages host>` (https, no trailing slash, the only origin CORS allows), `TRUST_PROXY_HOPS=1` (**start value, confirm in staging**: log the client IP seen for two different networks and check they differ), `AUTH_FIREBASE_PROJECT_ID`, `AUTH_ALLOWED_EMAIL_DOMAINS`, `AUTH_ADMIN_EMAILS`, `AUTH_ALLOWLIST_PATH=/etc/secrets/participants.txt`, `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/firebase-service-account.json`, `POLYGON_AMOY_CHAIN_ID=80002`, `PURCHASE_RECEIPTS_ENABLED=false`, `PURCHASE_RECEIPT_PUBLISHER_ENABLED=false`. Any further required name is listed in `ENVIRONMENT_VARIABLES.md`; the API refuses to start and names what is missing.
4. Environment variables (**secret**, mark as secret): `DATABASE_URL_POOLED` (Neon pooled), `REDIS_URL` (Upstash `rediss://`).
5. **Secret Files**: `firebase-service-account.json` and `participants.txt` (paste contents in the dashboard). Render mounts them under `/etc/secrets/`. The image runs as an unprivileged user; whether it can read them is unverified (R2): if the log says `Could not read the participant allowlist file`, that is the cause.
6. Do not set `FIREBASE_AUTH_EMULATOR_HOST`, `ALLOW_DEV_AUTH` or `VITE_*` here.
   **Free limits:** 750 instance-hours a month, sleeps after 15 minutes idle, 512 MB, 0.1 CPU, 5 GB outbound a month; charges: none on Free, never switch the instance type.
   **Verification:** (a) deploy log shows the app listening and no `Missing ...` or `must be` configuration error; (b) `curl https://<service>.onrender.com/health` is 200; (c) `/health/ready` is 200; (d) `curl -i -H 'Origin: https://<pages host>' .../health` returns `access-control-allow-origin` equal to that origin and nothing for another origin; (e) `/v1/me` without a token is 401; (f) logs contain no secret values.

## 6. Close the loop

Set Pages `VITE_API_BASE_URL` to the Render URL and rebuild; add the Pages host to Firebase Authorized domains; confirm `APP_ORIGIN` equals the Pages origin. Then sign in with a test account and walk the staging validation list in `STAGING_DEPLOYMENT_PLAN.md` section 3.

## 7. GitHub (receipt tracker)

The workflow `.github/workflows/receipt-tracker.yml` runs only if the **repository variable** `RECEIPT_TRACKER_ENABLED` is `true` and the repository is `Betalabs-Blockchain-Club/FrostBound`; it uses an **Environment** named `receipt-tracker`, top-level `permissions: {}` and job `contents: read`, concurrency group `receipt-tracker`, timeout 8 minutes, tracker only (no publishing), no pull-request trigger.

1. **Settings, Environments, New environment** `receipt-tracker` (optionally add required reviewers; for a cron job this would block every run, so leave it unprotected).
2. Environment secrets (not repository secrets): `DATABASE_URL_POOLED` (Neon staging pooled), `RECEIPT_LOCK_DATABASE_URL` (Neon staging direct), `POLYGON_AMOY_RPC_URL` (your RPC provider URL). The job fails fast by name if one is missing. This one environment serves staging first and is swapped for production values at launch.
3. Repository variable `RECEIPT_TRACKER_ENABLED`: **leave unset now**. The tracker has nothing to do until the receipt contract is deployed, publishing is enabled and an RPC exists. Schedule (in the file): `7,22,37,52 * * * *` every 15 minutes; on a private Free repository that is about $17.28 a month against $12 included, so before enabling either make the repository public or change the cron to hourly (about $4.32). Changing the cron is a code edit you approve.
4. Settings, Actions, General: workflow permissions read-only; fork pull-request workflows require approval.
   **Verification:** (a) environment has exactly the three secrets; (b) variable still unset; (c) after enabling later, Actions shows one run per tick and the job log prints names only; (d) never a pull-request trigger on this workflow.
