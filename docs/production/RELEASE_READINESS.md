# FrostBound release readiness (original repository, 2026-12-23)

Everything here was measured or read locally. Nothing was run against Firebase, Neon, Render or Polygon Amoy.

## 1. Bandwidth for 1,600 first visits (Render allows 5 GB a month on the Hobby workspace)

**Measured** from a production build of the final tree (`vite build` into a temporary directory):

| Item                                                                               | Raw                                        | Gzipped        |
| ---------------------------------------------------------------------------------- | ------------------------------------------ | -------------- |
| Whole shipped site (without the original uncompressed models the build step drops) | 57.0 MB                                    | n/a            |
| Entry JavaScript and CSS (everything `index.html` preloads)                        | 3.1 MB total JS, 0.53 MB for the entry set | 0.53 MB        |
| Optimised models, 122 files                                                        | 10.1 MB                                    | 4.9 MB         |
| Music, 13 tracks (one plays at a time; MP3 does not compress)                      | 26.5 MB                                    | 26.3 MB        |
| `ask-frosty.gif`, loaded with the app                                              | 0.96 MB                                    | 0.95 MB        |
| Loading image (webp)                                                               | 0.2 MB                                     | 0.2 MB         |
| Frosty PNG originals in `public/assets/frosty/` (not referenced by code)           | 6.6 MB                                     | not downloaded |

Tracks per stage: stage 1 largest 2.3 MB, stage 2 largest 2.6 MB, stage 3 largest 3.8 MB, stage 4 only 1.9 MB.

**Estimated** first visit (a browser run on the earlier tree measured 7.2 MB of models raw for the village scene, 24.4 MB transferred in total on the unminified dev server, which overstates scripts):

- Low: 0.53 (scripts) + 3.5 (models, if the host gzips `.glb`) + 1.9 (smallest track) + 0.96 (gif) + 0.2 + 0.5 (misc) = about **7.6 MB**.
- High: 0.53 + 7.2 (models uncompressed) + 3.8 (largest track) + 0.96 + 0.2 + 0.5 = about **13.2 MB**.

1,600 first visits is therefore **12 to 21 GB** against 5 GB, so it does not fit. About 380 to 660 first visits fit. Overage is $0.15 per GB if a card is on file (roughly $1 to $2.5 here), and suspension if not. Repeat visits depend on cache headers, which are not set anywhere in the repository (no `render.yaml` or `_headers`). Whether Render compresses `.glb` is **unverified**.

**Practical savings, none applied:**

1. Check `content-encoding` for `.glb` on the first staging deploy (up to about 5 MB saved per visit).
2. Set long `Cache-Control` on hashed assets (repeat visits near zero).
3. Convert `ask-frosty.gif` to WebP or MP4 (estimated 0.7 MB saved; not measured).
4. Re-encode music at a lower bitrate (estimate only; current bitrate not checked).
5. Do not deploy `public/assets/frosty/*.png` (6.6 MB of deploy size, never downloaded).
6. Meshopt or KTX2 for models: large, needs a visual comparison. A free external static host or CDN: its limits and terms were not checked here, and it changes the approved architecture, so it is an owner decision.

## 2. Capacity (300 to 500 concurrent players)

Not supported by evidence. The only measurements are local, from an earlier scratch run of the same API endpoints (load tool: `apps/api/scripts/loadtest/`, not re-run on this tree): with the server capped to 0.1 CPU and 512 MB, 300 players at one request a second gave p50 0.7 / p95 50 / p99 600 ms with no server errors; 500 players at one request a second saturated it (p50 32 / p95 438 / p99 902 ms, 9 network errors). Database, load generator and server shared one machine, with sub-millisecond database latency and no TLS. Real player request rates, Neon latency and cold starts were not measured. Do not state a concurrent-player capacity.

## 3. External integration checklist (owner-provided; nothing done)

Config the code requires in production (`apps/api/src/config/production.ts`, `.env.example`):

| Area         | What is needed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Firebase     | A Firebase project; `AUTH_FIREBASE_PROJECT_ID` equal to `VITE_FIREBASE_PROJECT_ID`; web build variables `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_APP_ID`; Google sign-in enabled; the production domain in Authorized domains; a service-account file for `GOOGLE_APPLICATION_CREDENTIALS` (startup refuses without it; how to deliver a file on Render Free is unverified); `AUTH_ADMIN_EMAILS`, `AUTH_ALLOWED_EMAIL_DOMAINS` or `AUTH_ALLOWLIST_PATH` as intended. `FIREBASE_AUTH_EMULATOR_HOST` and `ALLOW_DEV_AUTH` must stay unset. |
| Neon         | `DATABASE_URL_POOLED` (TLS, non-local); a direct URL for migrations; migrations applied in order 0001 to 0014 (0014 is Secret Santa and is in this repository); check `schema_migrations` on the target branch first. Use `/health`, not `/health/ready`, for Render's health check, because the latter queries the database and would keep Neon awake.                                                                                                                                                                                                              |
| Render API   | No `render.yaml` exists; `Dockerfile.api` does. Set `NODE_ENV=production`, `APP_ORIGIN` (CORS allows exactly this origin), `TRUST_PROXY_HOPS` (required; one digit; without it every player shares one rate-limit bucket), `REDIS_URL` or `RATE_LIMIT_ALLOW_LOCAL=true`. Render Free sleeps after 15 minutes and has no background workers.                                                                                                                                                                                                                          |
| Render web   | Static site with the `VITE_*` variables set at build time; `VITE_DEMO_MODE` unset. SPA rewrite to `index.html` and cache headers are not configured in the repository.                                                                                                                                                                                                                                                                                                                                                                                               |
| Polygon Amoy | `PURCHASE_RECEIPTS_ENABLED` and `PURCHASE_RECEIPT_PUBLISHER_ENABLED` stay false until the owner enables them; `POLYGON_AMOY_CHAIN_ID` 80002; RPC secret refs `POLYGON_AMOY_RPC_PRIMARY_SECRET_REF` (and fallback); `RECEIPT_PUBLISHER_ADDRESS` and `RECEIPT_PUBLISHER_SIGNER_SECRET_REF` (the signer must belong to that address or the API refuses to start); `PURCHASE_RECEIPT_CONTRACT_ADDRESS` after the owner deploys the receipt contract; a funded Amoy test wallet for gas (the publisher pays gas, so players never sign).                                  |
| GitHub       | `receipt-tracker.yml` runs every 15 minutes and needs secrets `DATABASE_URL_POOLED`, `RECEIPT_LOCK_DATABASE_URL`, `POLYGON_AMOY_RPC_URL`; at that rate a private repository on GitHub Free exceeds the $12 included compute ($17.28 a month if each run bills one minute; hourly is $4.32). Repository visibility and schedule are owner decisions.                                                                                                                                                                                                                  |
| DNS          | A custom domain for the site and API, with `APP_ORIGIN` and Firebase authorised domains updated to match.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## 4. CI

`ci.yml` previously ran `npm test` with no database, so every PostgreSQL-backed test skipped there (receipts, ledger, purchase, persistence). A job `api-database` was added: it starts a throw-away PostgreSQL 17 with `fsync`, `synchronous_commit` and `full_page_writes` off (test data only; never for real data), gives `TEST_DATABASE_URL` its own database (the Secret Santa test drops and recreates `players`), migrates the shared one, and runs the full API suite with Redis. It parses as valid YAML. It has **not** been run on GitHub and was not linted with `actionlint` (not installed here). No skips were added or removed.

## 5. Stage-4 crowd test flake

Root cause: the test asserted that no two walking villagers were closer than 0.4 m at a single instant. Walkers ease apart only below 0.55 m, one simulation step at a time, so two people passing can touch for a moment (a reading of 0.21 m was captured). A second failure was the helper throwing on a briefly absent canvas. The test now polls until overlap is 0 within 8 s (a persistent overlap still fails) and reports an empty crowd while the canvas is absent. Before: 2 of 6 runs of the failing test sequence failed on desktop. After: 8 of 8 desktop and 5 of 5 mobile pass. The brief overlap is a cosmetic limitation of the crowd simulation and was not changed.

## 6. Accessibility

Banner title ink darkened from `#34190a` to `#1a0c03`: the settled banner measured 3.43 (desktop) and 3.99 (mobile) at the 5th-percentile background pixel against the 3.0 needed for large text, up from 2.92 to 3.04. Axe 4.14 (WCAG 2 A/AA, 2.1 AA, best practice) reports 0 violations on the village, the Frosty chat and the open Inventory on desktop and mobile; `color-contrast` stays "incomplete" for text over gradients and the canvas. Not verifiable here: screen-reader announcements, reading order of the 3D hotspots, and contrast of in-world signs. Those need a person with NVDA, VoiceOver or TalkBack.

## 7. Final local closure (2026-12-23)

### Measured first visit (replaces the estimates in section 1)

Production build served through the e2e harness on real GPU Chromium, village loaded, 20 s after the canvas appeared; local requests only, transfer sizes estimated with gzip level 6 (no host compression was measured). Desktop and mobile were identical.

| Type                     | Files | Raw          | Gzip estimate |
| ------------------------ | ----- | ------------ | ------------- |
| Models (`.glb`)          | 28    | 7.13 MB      | 3.32 MB       |
| Music (`.mp3`)           | 2     | 2.78 MB      | 2.76 MB       |
| Images (`.webp`, `.gif`) | 7     | 0.63 MB      | 0.63 MB       |
| Data (`.json`, `.bin`)   | 8     | 0.30 MB      | 0.03 MB       |
| **Assets total**         | 45    | **10.84 MB** | **6.75 MB**   |

Scripts and CSS add about 0.53 MB gzipped, so a first visit is about **7.3 MB** if the host gzips `.glb` and **11.4 MB** if not. Largest files: `scene.glb` 4.73 MB, `frost-waltz.mp3` 1.86 MB, `oh-christmas-tree.mp3` 0.92 MB, `ask-frosty.gif` 0.42 MB. The whole 5 GB allowance covers about 440 to 690 first visits; 1,600 first visits needs **11.7 to 18.2 GB**. **The 5 GB limit is not solved.**

### Optimisations: none applied, and why

- Music already loads the next track only when under 25 s remain (`features/music/music.ts`), so nothing is left to defer without changing playback.
- Animated `ask-frosty.gif` to WebP measured 0.42 MB to 0.21 MB at quality 80 (lossy, about 0.2 MB saved, 3% of a visit); not applied because it changes visible output for little gain.
- Models, caching and compression need hosting decisions or visual comparison: confirm gzip or brotli on `.glb`, long `Cache-Control: public, max-age=31536000, immutable` on hashed files under `/assets/`, and `no-cache` on `index.html`. Repeat visits would then be near zero, which is the largest real saving, but it cannot be measured until a host exists. Meshopt or KTX2 for `scene.glb` (4.7 MB) is the largest single remaining target.

### CI verification

- `actionlint` 1.7.12 (installed in a temporary virtualenv outside the repository) reports **no issues** for all three workflows.
- The new job's PostgreSQL step was run verbatim in a temporary container on a spare port: it became ready, `fsync`, `synchronous_commit` and `full_page_writes` all reported `off`, `fb_tests` was created, and the container was removed. The job's migrate step uses `DATABASE_URL`, which only affects the disposable database. Not verified: the GitHub runner itself, `docker` availability there (standard on `ubuntu-latest`), and the Redis service health on GitHub. No workflow was triggered and no secret touched.

### Capacity (local, not a guarantee)

Environment: this laptop, API server under `systemd-run` with a 10% CPU quota (about one tenth of a core, to approximate Render Free's 0.1 CPU), local PostgreSQL 17 in Docker, load generator on the same machine, 600 seeded players, pool of 10, keep-alive HTTP, rate limits raised so they do not mask throughput, unauthenticated `/v1/me` excluded because it returned 503 without auth configured. Raw output: `recovery/logs/load-final.out`.

| Stage              | Users | Think time | Requests | req/s | p50     | p95      | p99      | Errors         |
| ------------------ | ----- | ---------- | -------- | ----- | ------- | -------- | -------- | -------------- |
| warm-up (5 s)      | 20    | 0          | 2,353    | 462   | 3.5 ms  | 99.6 ms  | 195.9 ms | 0 network      |
| saturation (20 s)  | 16    | 0          | 13,672   | 684   | 2.1 ms  | 95.1 ms  | 98.1 ms  | 0 network      |
| 300 players (30 s) | 300   | 1 s        | 8,893    | 283   | 0.8 ms  | 91.8 ms  | 344.5 ms | **15 network** |
| 500 players (30 s) | 500   | 1 s        | 14,149   | 449   | 25.3 ms | 309.2 ms | 686 ms   | 0 network      |
| 500 players (30 s) | 500   | 3 s        | 4,967    | 145   | 0.8 ms  | 39.2 ms  | 532 ms   | 0 network      |

The 4xx counts (up to 8%) are expected application responses from the mixed request set and were not broken down. Peak server memory 166 MB (512 MB limit). Saturation is about 680 req/s at this quota; the 500-player, 1-request-a-second run sits at roughly two thirds of that with p95 309 ms. The earlier 300-player run had no network errors and this one had 15, so even 300 is not clean. Neon latency, TLS, cold starts after sleep, real request mixes and Render's actual CPU were not measured. This supports no concurrent-player claim for Render Free.

### Accessibility, remaining

- Hotspots are native `<button>` elements, each with an accessible name (`<place>: <description>`), inside a labelled group, so they are reachable by keyboard and by assistive technology. Panels are keyboard-scrollable regions and Escape returns focus to the opener (covered by an e2e test on both viewports).
- In-world signs and the Common Tree banner are rendered inside the canvas, so they have no text alternative and no measurable DOM contrast; this was not changed. Their wording duplicates the labelled hotspots and the page heading, but that was not verified with a screen reader.
- **Manual testing needed:** NVDA (Windows), VoiceOver (macOS and iOS), TalkBack (Android): reading order of the hotspot group, announcement of dialogs opening and closing, focus return, the banner announcement, the Frosty chat, and the touch movement control.

### Owner decisions remaining

1. Choose the static host and compression/cache setup, or accept the bandwidth overage.
2. Decide whether `scene.glb` (4.7 MB) is worth a visual-comparison pass with Meshopt.
3. Provide Firebase, Neon, Render and Amoy credentials and approve the first staging deploy.
4. Choose the tracker schedule against GitHub's $12 allowance.
5. Decide on capacity targets after a load test against a real staging environment.
