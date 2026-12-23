# Free-tier architecture

## Current
Browser (Vite SPA) -> API (`node:http`, one process: routes + receipt tracker + publisher loops) -> Neon Postgres; Firebase for sign-in; optional Redis for shared rate limits; Polygon Amoy RPC for receipts.

## Proposed ($0)
| Tier | Service | Notes |
|---|---|---|
| Static web + assets | Cloudflare Pages | `npm run build`, deploy `apps/web/dist`; `_headers` included |
| API + receipt workers | **One always-on Node container** (existing `Dockerfile.api`) on a host that costs $0 | see "Persistent host" |
| Public API edge | Cloudflare Tunnel (free) to the host, TLS, hides origin IP | set `TRUST_PROXY_HOPS=1` |
| Database | Existing Neon Free | pooled URL for runtime, **direct** URL for migrations |
| Auth | Existing Firebase (Spark) | add Pages domain to authorised domains |
| Rate limits | In-memory, one instance (`RATE_LIMIT_ALLOW_LOCAL=true`) | no Redis |
| CI | GitHub Actions | unchanged |

## Can the current API run on Cloudflare Workers? **No, not as is, and not within the free plan.**
1. Free Workers: 10 ms CPU per request and 100,000 requests/day ([limits](https://developers.cloudflare.com/workers/platform/limits)). Players poll ~8 requests/min each; 400 users send ~3,200/min, so the daily budget lasts ~31 minutes. Even 10 users online 24 h would exhaust it.
2. `child_process`/`fs` (age-encrypted publisher key, allowlist file), `node:http` server, `pg` over TCP, `redis` TCP, long-lived `setInterval` workers are not Workers-shaped. A compatibility layer would be a rewrite of the server entry, secrets loading, and worker scheduling.
3. A thin Worker could front only cacheable public reads (`/v1/village/state`, `/v1/community/level`, `/v1/catalogue`), but they are a minority of traffic and still count against 100k/day.

## Persistent host (decision needed)
Persistent workers can be supported for $0 only on a host you control or a vendor tier I could not verify:
- Own always-on machine (e.g. existing PC/Raspberry Pi) + Cloudflare Tunnel: $0, you carry uptime, power and network.
- Vendor "always free" VMs (e.g. Oracle Cloud Always Free): $0 if you stay within Always Free shapes, but sign-up needs a card and an accidental upgrade bills. I did not verify current terms. **Needs your decision and your verification.**
- Render's free web service sleeps after 15 minutes idle ([source](https://render.com/hosting/nodejs)): unsuitable for the publisher loops.
No paid option is assumed anywhere.

## Background jobs: what can move
| Job | Idempotent / recoverable? | Scheduled (cron) OK? | Needs persistent? |
|---|---|---|---|
| Receipt publisher pass | Yes: signed tx saved to DB outbox before broadcast, one unresolved tx per account enforced by DB rule, contract rejects duplicate IDs | Yes, if a runner can hold the publisher key and finish a pass (~seconds). GitHub Actions cron is >=5 min granularity, best effort | No, but delivery latency becomes minutes |
| Confirmation tracker pass | Yes (counts confirmations from chain) | Yes, same caveats | No |
| Admin audit log retry | In-process retry queue | No | Yes (in-process) |
| Secret Santa / activities | Request-driven, no timers | n/a | No |
A standalone one-pass entrypoint (`worker.ts` calling existing `tracker.run()` and `publisher.run()`) does not exist; adding it is a small change but touches the blockchain path, so it is **not made** here. Putting the publisher key in GitHub Actions secrets widens its exposure; prefer the always-on host.
