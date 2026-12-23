# FrostBound on Render + Neon — deployment preparation (not deployed)

Status: **preparation only**. Nothing here was executed against Render, Neon,
GitHub or an RPC. Limits and prices below come from memory or from docs read
earlier in this project and **must be re-checked on the vendors' pages before
launch**. Variable _names_ only; never commit values.

## 1. Services

| Service                   | Type                                       | Notes                                                               |
| ------------------------- | ------------------------------------------ | ------------------------------------------------------------------- |
| `frostbound-web`          | Render **Static Site**                     | Free. Built from `apps/web`.                                        |
| `frostbound-api`          | Render **Web Service** (Node), Free plan   | Sleeps when idle.                                                   |
| Neon project `frostbound` | Postgres                                   | Use branch **Development** first, never `production` for rehearsal. |
| Receipt tracker           | **GitHub Actions** (`receipt-tracker.yml`) | Not a Render service. See section 8.                                |

## 2. Commands

- **API build:** `npm ci && npm run build --workspace @frostbound/contracts && npm run build --workspace @frostbound/api`
- **API start:** `node apps/api/dist/main.js` (there is no `start` script; `tsc` emits `dist/main.js`; confirm the path after the first build).
- **Web build:** `npm ci && npm run build --workspace @frostbound/contracts && npm run build --workspace @frostbound/web`; publish directory `apps/web/dist`.
- **Health checks:** `GET /health` (liveness, cheap) and `GET /health/ready` (readiness). Point Render's health check at `/health`.
- **Port:** the API reads `API_PORT`, not Render's `PORT`. Set `API_PORT=10000` (Render's default). Do not rely on `PORT`.

## 3. Environment variables (names; which service needs them)

**API (runtime):** `NODE_ENV=production`, `API_PORT`, `APP_ORIGIN` (exactly one https origin, no trailing slash), `DATABASE_URL_POOLED`, `TRUST_PROXY_HOPS` (required; set the number of proxies in front, verify with a test request, 0 if unsure is safe but weakens per-IP limits), `AUTH_FIREBASE_PROJECT_ID`, `AUTH_ALLOWED_EMAIL_DOMAINS`, `AUTH_ALLOWLIST_PATH` (a file path: on Render Free ship the allowlist as a Secret File or in the build, since there is no persistent disk; this is unverified), `AUTH_ADMIN_EMAILS`, `GOOGLE_APPLICATION_CREDENTIALS` (path to a Render _Secret File_; Render Free has no persistent disk), `RECORD_PSEUDONYM_SECRET`, and either `REDIS_URL` (`rediss://`, with password) **or** `RATE_LIMIT_ALLOW_LOCAL=true` (acceptable for exactly one instance; limits are then per process).
**API, only if receipts are enabled:** `PURCHASE_RECEIPT_CONTRACT_ADDRESS`, `RECEIPT_ADMIN_ADDRESS`, `RECEIPT_PUBLISHER_ADDRESS`, `POLYGON_AMOY_CHAIN_ID`, `POLYGON_AMOY_RPC_PRIMARY_SECRET_REF`, `POLYGON_AMOY_RPC_FALLBACK_SECRET_REF`, `RECEIPT_PUBLISHER_SIGNER_SECRET_REF`.
**Must be unset or false in production (startup refuses otherwise):** `ALLOW_DEV_AUTH`, `FIREBASE_AUTH_EMULATOR_HOST`, `VITE_DEMO_MODE`, `CHAIN_INDEXER_ENABLED`, `SECRET_SANTA_ENABLED`.
**Web (build time, public):** `VITE_API_BASE_URL`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`. These are compiled into the bundle; put no secret in them.
**GitHub tracker workflow (environment `receipt-tracker`):** secrets `DATABASE_URL_POOLED`, `RECEIPT_LOCK_DATABASE_URL`, `POLYGON_AMOY_RPC_URL`; repository variable `RECEIPT_TRACKER_ENABLED`.
**Operator shell only (never on Render):** `DATABASE_URL` (direct, non-pooled) for migrations.

## 4. Neon: pooled vs direct

- API and tracker use the **pooled** URL (`DATABASE_URL_POOLED`). The pool is capped at 5 connections, with a 5 s connect and 15 s query timeout.
- **Migrations and the receipt advisory-lock connection need a direct (non-pooler) URL** (`DATABASE_URL`, `RECEIPT_LOCK_DATABASE_URL`): session-level locks and DDL do not survive transaction pooling.
- Neon scales to zero when idle; the first query after a pause is slow. The pool's idle-error handler absorbs server-ended connections.
- `statement_timeout` cannot be a startup parameter through the pooler; see `SECURITY_AUDIT_REPORT.md`.

## 5. Migrations (operator procedure)

1. Rehearse on the **Development** branch only: `DATABASE_URL=<direct dev url> npm run db:migrate --workspace @frostbound/api` (from a trusted shell, not CI).
2. Migrations 0001–0013 are applied in order and recorded; re-running is a no-op. Rollback scripts exist for 0006, 0008–0013 in `apps/api/migrations/rollback/` (verified locally on a disposable database only).
3. Take or confirm a Neon restore point first; apply to `production` only after the Development rehearsal passes the checks in section 9. Migration 0014 belongs to the excluded Secret Santa work and is **not** in this tree.

## 6. CORS, domain, flags

- CORS allows exactly `APP_ORIGIN`. For a custom domain, set `APP_ORIGIN` to it (https, no path), add the domain to Render and Firebase authorised domains, and rebuild the web with the matching `VITE_API_BASE_URL`.
- Optional feature flags default off; Secret Santa cannot be enabled in production.

## 7. Sleep and wake (Render Free)

The API service sleeps after inactivity and takes roughly a minute to wake (verify current behaviour). Consequences: the first player request after idle is slow or may time out; in-memory state (the admin audit screen cache, local rate-limit counters, anything not in Postgres) resets on every wake; the in-process receipt publisher/tracker loops do not run while asleep, which is why the tracker runs from GitHub Actions. Do not use a keep-alive pinger without checking Render's terms and the monthly free-hours cap.

## 8. Receipt tracker scheduling and GitHub cost

`receipt-tracker.yml` runs `7,22,37,52 * * * *` (96 runs/day, ~2,880/month), is gated by a variable, uses pinned actions and tracker-only mode (no signer, never publishes).

- **Public repository:** GitHub-hosted runner minutes are free; cost $0.
- **Private repository:** minutes are billed against the plan's included allowance. If each run bills at least one minute (rounding rules not confirmed), that is **at least ~2,880 minutes/month**, which can exceed a free allowance; at Linux's list rate this is about $17/month at the current list rate (see section 11). **Not free by default.** Mitigations: make the repo public (check what it exposes first), lengthen the schedule (hourly = ~720 runs), or run the tracker from an operator machine/cron instead.
- The runner's idle shortcut avoids RPC calls when nothing is pending but still starts a job.

## 9. Pre-deploy checklist

1. Re-run locally: API, web, contracts, receipt tests, type-checks, lint, format, builds (all green as reported in the final report).
2. Neon Development branch: apply migrations; run the API against it with `NODE_ENV=production` config and confirm startup passes `assertProductionConfig`.
3. Confirm `/health` and `/health/ready` return 200 on Render before enabling traffic.
4. Sign in with a real account; check `/v1/me` returns 200; check CORS from the real origin.
5. Verify an admin action writes a row to `admin_audit_log`.
6. Only then consider receipts: deploy/record the contract on Amoy, set receipt variables, enable the tracker variable.
7. Playwright/E2E and any real-network checks are **not** part of this preparation.

## 10. Honest monthly cost estimate

| Item                                                                                                                                                                                                                                                   | Estimate                                                         | Risk                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------- |
| Render static site                                                                                                                                                                                                                                     | $0                                                               | Bandwidth caps apply                                |
| Render API (Free)                                                                                                                                                                                                                                      | $0                                                               | Sleeps; monthly free-hours cap; cold starts hurt UX |
| Neon Free                                                                                                                                                                                                                                              | $0                                                               | Storage/compute-hour caps; scale-to-zero latency    |
| Redis for shared rate limits                                                                                                                                                                                                                           | $0 only if skipped (`RATE_LIMIT_ALLOW_LOCAL=true`, one instance) | A free hosted Redis may exist but was not evaluated |
| GitHub Actions tracker                                                                                                                                                                                                                                 | **$0 if public; roughly $0–$20+ if private**                     | Depends on billing rounding and plan credit         |
| Polygon Amoy gas                                                                                                                                                                                                                                       | testnet, no money                                                | Faucet availability                                 |
| **Total: $0 is achievable only with a public repo (or a reduced tracker schedule) and one API instance; it is not guaranteed.** At 1,600 users and 300–500 concurrent, a single free API instance with sleep is a capacity risk, not just a cost risk. |

## 11. Free-tier limits, read from the official pages (2026-12-23)

Each page was fetched in full on 2026-12-23 and quoted figures are exact. Neon's pages show their own "last updated" dates; Render's and GitHub's pages showed none.

| Service        | Figure                                                                                                                                                                                                                                                                                                                                                                                                   | Source                                                                                                                                                               |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render         | 750 Free instance hours per workspace per calendar month; a Free web service spins down after 15 minutes without inbound traffic and takes about one minute to wake; spun-down time does not use hours; when the hours run out all Free web services are suspended until next month                                                                                                                      | https://render.com/docs/free                                                                                                                                         |
| Render         | Free web service: 512 MB RAM, 0.1 CPU; no persistent disk, no background workers, no SSH, no scaling past one instance, ephemeral filesystem, may restart at any time; outbound ports 25, 465, 587 blocked                                                                                                                                                                                               | https://render.com/docs/free , https://render.com/pricing                                                                                                            |
| Render         | Hobby workspace includes 5 GB outbound bandwidth per month (then $0.15 per GB) and 500 build minutes (then $5 per 1,000). Free services count against these. With no payment method, exceeding bandwidth suspends all Free services; exceeding build minutes disables new builds.                                                                                                                        | https://render.com/pricing , https://render.com/docs/free                                                                                                            |
| Render         | Static sites are free to deploy. Whether they use instance hours is not stated (only "Free web service" is described as using them).                                                                                                                                                                                                                                                                     | https://render.com/docs/free                                                                                                                                         |
| Neon Free      | 100 CU-hours per project per month (the page's example: a 0.25 CU compute for 400 hours); autoscaling up to 2 CU; compute suspends after 5 minutes idle and this cannot be turned off; 1 GB storage per project; 5 GB egress per project per month; 6-hour history window                                                                                                                                | https://neon.com/pricing (updated 2026-12-14), https://neon.com/docs/introduction/plans (2026-12-19), https://neon.com/faqs/free-plan-limits-and-quotas (2026-12-07) |
| Neon Free      | At 100 CU-hours or 5 GB egress the project's compute is suspended until the next period (connections fail); storage over 1 GB makes size-increasing writes fail. Nothing is billed or deleted. Minimum compute size on Free and a pooled-connection cap for Free are **not stated** on these pages.                                                                                                      | same                                                                                                                                                                 |
| GitHub Actions | Standard runners are free in public repositories. A private repository on a GitHub Free account includes **$12 of compute per month** (not minutes); standard Linux 2-core costs **$0.006 per minute**; without a payment method usage is blocked once the quota is used. The rounding rule is not stated on these pages; scheduled-workflow caveats (inactivity pause, delays) are not covered by them. | https://docs.github.com/en/billing/concepts/product-billing/github-actions , https://docs.github.com/en/actions/concepts/billing-and-usage                           |

### Calculations

**Receipt tracker on GitHub Actions, private repository** (assuming each run bills one minute; real run time is unmeasured, and longer runs multiply these):

| Schedule                                     | Runs a month | Minutes | Cost at $0.006 | Against the $12 quota                                                                                                |
| -------------------------------------------- | ------------ | ------- | -------------- | -------------------------------------------------------------------------------------------------------------------- |
| Every 15 min (current: `7,22,37,52 * * * *`) | 2,880        | 2,880   | $17.28         | **over by $5.28**; with no payment method the quota is gone after about 2,000 minutes (day 21) and the tracker stops |
| Every 30 min                                 | 1,440        | 1,440   | $8.64          | inside                                                                                                               |
| Hourly                                       | 720          | 720     | $4.32          | inside                                                                                                               |

If a run really takes two billed minutes, the 15-minute schedule is $34.56 and hourly is $8.64. Measure one real run before choosing. A public repository makes all of this free, but repository visibility was not changed or assumed.

**Neon compute** (assumes a 0.25 CU compute, which the page uses as its example; the Free minimum is not stated). Each tracker run wakes the database, which then stays up for the 5-minute idle tail, about 5.5 minutes:

| Source                       | Active hours a month     | CU-hours at 0.25 CU |
| ---------------------------- | ------------------------ | ------------------- |
| Tracker every 15 min         | 96 x 30 x 5.5 / 60 = 264 | 66                  |
| Tracker hourly               | 24 x 30 x 5.5 / 60 = 66  | 16.5                |
| Players active 8 hours a day | 240                      | 60                  |
| Quota                        |                          | 100                 |

The 15-minute tracker plus an 8-hour player day is about 126 CU-hours, over the quota; hourly is about 77. Overlaps shrink both totals, and a compute that scales above 0.25 CU under load raises them. **Do not point Render's health check at `/health/ready` or an uptime pinger at it: it queries the database and would keep Neon awake all month** (730 h x 0.25 = 182 CU-hours). Use `/health`.

**Render bandwidth.** The browser test measured 24.4 MB transferred on a cold load (7.2 MB of it models), from the development server, so a production figure is lower for scripts but was not measured. At even 10 MB a first visit, 1,600 players is 16 GB against 5 GB included: about $1.65 per extra 11 GB at $0.15 per GB if a card is on file, or suspension of the free services if not. Cached repeat visits cost far less, provided the static host sends long cache headers (not checked).

**Render hours.** One always-on API service is at most 744 of 750 hours; a second free web service would not fit. It sleeps when idle, so real use is lower.

### Can this stay at $0/month?

Not guaranteed. It holds only if all of these are true: the tracker runs hourly (or the repository is public), traffic keeps Neon under 100 CU-hours, and first-visit downloads stay under about 5 GB a month in total (roughly 500 first-time visitors at 10 MB). The likely failure mode for each limit is suspension, not a bill, except Render bandwidth and GitHub minutes, which bill if a card is on file. Serving the model files from a different free static host would remove the bandwidth risk but changes the approved architecture, so it needs the owner's decision.

## 12. Measured performance (local; see the review document)

Run with `apps/api/scripts/loadtest/run.mjs` against a throwaway local Postgres. The server, load generator and database share one 16-core machine, with sub-millisecond database latency and no TLS, so these numbers flatter the real deployment. They are not a statement about Render or Neon.

| Setup                                          | Load                          | Throughput          | p50 / p95 / p99      | Errors           | Server                          |
| ---------------------------------------------- | ----------------------------- | ------------------- | -------------------- | ---------------- | ------------------------------- |
| Uncapped, pool of 10                           | 64 connections, no think time | 10,294 req/s        | 4.9 / 13.3 / 16 ms   | 0 5xx            | one core saturated, 332 MB peak |
| Uncapped                                       | 500 players, 1 req/s each     | 475 req/s           | 0.6 / 1.5 / 5.6 ms   | 0 5xx            | 12% of a core, 227 MB           |
| **Capped to 0.1 CPU and 512 MB** (Render Free) | 16 connections, no think time | 693 req/s (ceiling) | 2.0 / 94.9 / 98.9 ms | 0 5xx            | 10% (the cap), 146 MB           |
| Capped                                         | 300 players, 1 req/s each     | 284 req/s           | 0.7 / 50 / 600 ms    | 0 5xx            | 8%, 147 MB                      |
| Capped                                         | 500 players, 1 req/s each     | 444 req/s           | 31.7 / 438 / 902 ms  | 9 network errors | 10% (saturated), 151 MB         |
| Capped                                         | 500 players, 1 req every 3 s  | 149 req/s           | 0.7 / 23.6 / 350 ms  | 0                | 5%, 154 MB                      |

The mix is 97% reads over seven endpoints and 3% purchase attempts (most rejected as already owned, so the purchase write path is lightly covered). `/v1/me` was excluded because it needs the real Firebase wiring.

**Reading it:** on a 0.1 CPU instance the API saturates near 440 to 690 requests a second. 300 players at one request a second fits with a slow tail; 500 does not. 500 players at a request every 3 seconds fits. Real player request rates were not measured, so no concurrent-player count is supported by this evidence, and Neon round-trip latency, a cold Render wake (about a minute) and a cold Neon wake were not included.

## 13. Review against the code

- **Environment variables:** `config/production.ts` fails startup unless it finds `APP_ORIGIN`, `DATABASE_URL_POOLED` (TLS, not local), `TRUST_PROXY_HOPS` (a single digit), `GOOGLE_APPLICATION_CREDENTIALS`, and rate-limit storage (`REDIS_URL` or `RATE_LIMIT_ALLOW_LOCAL=true`), and refuses dev auth, demo mode and `SECRET_SANTA_ENABLED=true`. `GOOGLE_APPLICATION_CREDENTIALS` was missing from `ENVIRONMENT_VARIABLES.md` and is now added. **Set `TRUST_PROXY_HOPS=1` behind Render**; with 0, every player appears to come from the proxy and shares the 600 requests a minute per-IP limit. How to supply a service-account file on Render Free was not verified.
- **Migrations:** `0001` to `0013` are sequential with no gaps. A `rollback` folder exists. The scratch tree has no 0014 (Secret Santa is excluded). Apply with `npm run db:migrate --workspace @frostbound/api` using the **direct** (non-pooled) URL. Which migrations Neon's Development branch already has was not checked.
- **CORS:** `applyCors` in `server.ts` echoes one allowed origin from `APP_ORIGIN`.
- **Health:** `/health` is cheap liveness; `/health/ready` runs `SELECT 1` with a 2-second timeout.
- **Workers:** Render Free has no background workers and the API sleeps, so receipts are tracked by the GitHub Actions workflow, which never publishes.
- **Recovery and rollback:** Neon's Free history window is 6 hours. Take a manual `pg_dump` before each migration. Render rollback is a redeploy of the previous build.

### Needs real credentials or the owner's approval (none done)

1. Firebase production project, service-account credential and authorised domains.
2. Render services, the environment variables above, and the custom domain DNS.
3. Neon: confirm the Development branch's migration state, then apply migrations.
4. GitHub: repository visibility, the `RECEIPT_TRACKER_ENABLED` variable and Actions secrets, and the schedule choice.
5. Amoy contract address, publisher key and RPC settings (receipts stay off until then).
6. A decision on serving large model files from outside Render if bandwidth becomes the limit.

## 14. Cutting the first-visit download (estimates unless marked measured)

What `apps/web/dist` holds (measured, 87 MB): JavaScript 2.38 MB raw, 0.75 MB gzipped; CSS 0.14 MB raw, 0.03 MB gzipped; 266 model files 45.6 MB raw, 12.3 MB gzipped; 13 music tracks 26.5 MB (MP3 does not compress); Frosty PNGs 6.6 MB; the loading image 0.2 MB.

A cold load measured 24.4 MB on the development server (unminified scripts, so it overstates scripts). Everything below is arithmetic from the file sizes above, not a new browser measurement.

| Option                                                | Saves                                                                            | Notes                                                                                                                                                                                                                                           | Cost         |
| ----------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Turn on gzip or brotli for `.glb`                     | up to about 70% of model bytes (gzip ratio measured at 27% of raw on all models) | Whether Render serves `.glb` compressed is **not verified**; it depends on the content type. Check the response `content-encoding` header after the first staging deploy.                                                                       | $0           |
| Make sure only the first stage's music downloads      | 2 to 4 MB per visit                                                              | `music.ts` sets `preload = "auto"` on the element it plays; a check that other tracks do not start downloading is still needed.                                                                                                                 | $0           |
| Convert the four Frosty PNG originals to WebP         | 6.6 MB to 0.73 MB (**measured** with quality 82, a saving of 89%)                | Those copies in `public/assets/frosty/` look like originals; the app bundles smaller copies from `src/assets/frosty/` (`portraits.ts`). They are probably not downloaded at all, so leaving them out of the deploy may be enough. Not verified. | $0           |
| Long cache headers on hashed files                    | repeat visits near zero                                                          | Render static sites let you set headers in the dashboard or `render.yaml`; no header file exists in the repo yet.                                                                                                                               | $0           |
| Meshopt or Draco compression of models, KTX2 textures | large, not estimated                                                             | Changes visual assets; needs a visual comparison before use. Not attempted.                                                                                                                                                                     | $0, but work |
| Lazy-load models for places the player has not opened | unknown                                                                          | `Village3DScreen.tsx` preloads its model list up front; splitting it changes the loading flow. Not attempted.                                                                                                                                   | $0, but work |
| Different free static host or CDN                     | removes the 5 GB Render limit                                                    | Every free host has its own limits and terms, none were checked here, and it changes the approved architecture. **Owner decision.**                                                                                                             | unverified   |

Rough budget for a first visit, assuming gzip works on models and one track plays: scripts and styles 0.8 MB, models about 2 to 3.3 MB (7.2 MB raw times 0.27 to 0.45), one track 2 to 4 MB, loading image 0.2 MB, so about **5 to 8 MB** against the measured 24.4 MB. Against Render's 5 GB: 1,600 first visits is 8 to 13 GB, so **still over**; about 600 to 1,000 first visits fit. Repeat visits with cache headers add little. Without compression on models, the first visit is closer to 12 MB and about 400 first visits fit.

None of these were applied. They are listed so the owner can choose; a staging deploy is the first chance to measure real transfer sizes.

## 15. Start-up cost measured in the browser (Intel GPU, desktop)

A CPU profile of the first 4.5 s after the canvas appears showed the largest single block of village code was the walk-collision check: `navigation.ts` plus `canOccupy` took about 950 ms of self time (740 + 213 ms), because decoration placement tests thousands of candidate spots against every obstacle box. `canOccupy` now looks only at obstacles in nearby grid cells; `navigation.test.ts` checks 6,000 random positions against the plain scan, including obstacles added after the first call. In two profiles after the change this code no longer appears among the top 14 entries (each under about 60 ms). Total profile time stayed about 5.8 to 6.3 s because most of it is idle.

What remains is the renderer's first-use setup (`onFirstUse`, about 580 to 610 ms, Three.js compiling programs the first time they draw) and WebGL context creation (110 to 180 ms). These are the expected shader and GPU upload costs. They were not changed: precompiling or splitting them risks visual changes and would need its own before-and-after measurement. A frame-by-frame before/after of the 130 to 880 ms long frames was **not re-measured**, so the claim is limited to the CPU-profile change above.
