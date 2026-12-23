# Free-tier limits (checked 2026-12-22; providers change these, re-verify before relying on them)

| Service | Limit that matters | Source | FrostBound impact |
|---|---|---|---|
| Neon Free | 100 CU-hours/project/month, 1 GB storage/project, autoscale up to 2 CU, scale to zero after 5 min (cannot be disabled), writes fail over 1 GB, no overage billing. Older pages still show 0.5 GB. Connection limit not retrieved. | [Neon plans](https://neon.com/docs/introduction/free-plan), [FAQ](https://neon.com/faqs/free-plan-limits-and-quotas) | Polling keeps compute awake; see audit finding 2. 1,600 players fit in 1 GB easily; ledger/messages growth should be watched |
| Cloudflare Workers Free | 100,000 requests/day, 10 ms CPU/request, 50 subrequests, 128 MB; resets 00:00 UTC | [Workers limits](https://developers.cloudflare.com/workers/platform/limits) | Cannot host the API (arithmetic in CAPACITY_PLAN) |
| Cloudflare Pages Free | 20,000 files/site, 25 MiB/file, ~500 builds/month, 100 custom domains; static asset requests free and unlimited; Functions count against Workers quota | [Pages limits](https://developers.cloudflare.com/pages/platform/limits) | Build is 583 files, largest <5 MB: fits. Do not use Pages Functions for the API |
| Upstash Redis Free | 500K commands/month, 250 MB, 10 GB bandwidth, 10K cmd/s; over-limit commands error | [Upstash billing](https://upstash.com/docs/redis/overall/billing) | Per-request rate limiting would use it up in ~1-2 h of event load; not used |
| Render free web service | sleeps after 15 min idle | [Render](https://render.com/hosting/nodejs) | Unsuitable for in-process workers |
| Firebase Auth (Spark) | not re-verified here | check console | Sign-ins only; token verification is local |
| GitHub Actions | free allowance, scheduled jobs best effort | GitHub docs | CI only |
| Cloudflare Tunnel | free | Cloudflare docs (not re-verified) | API exposure |
| Polygon Amoy RPC | provider quota unknown | provider dashboard | Publisher/tracker call it every 10-15 s |

Known incompatibilities: API vs Workers (Node APIs, CPU cap, request cap); persistent workers vs sleeping free web hosts; Upstash vs per-request limiter. Outstanding blockers: choose host, confirm Neon branch/CU-hours, Polyfork licence, apply 0014, staging load test.
