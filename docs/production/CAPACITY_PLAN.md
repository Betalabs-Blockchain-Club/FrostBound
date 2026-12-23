# Capacity plan

**Everything measured here is local simulation on a 16-thread dev machine (one Node process, local Postgres 16 in Docker, loopback, no network latency, dev-only auth bypass). It is not staging and not production capacity.** No capacity target is claimed as supported.

## Load profile (from the code)
In the village each player polls: `/v1/activities` + `/v1/inventory` every 30 s, `/v1/community/level` every 20 s, `/v1/announcements` every 60 s = **8 requests/min/player** (`Village3DScreen.tsx` ~1083 and ~1713, `Announcements.tsx:18`). Screens add more (purchase history 15 s, Secret Santa 15 s). Each authenticated request used to run 2 SQL statements in `getOrCreate` before the handler.

| Users | Req/s (profile) | Req/min | Workers-free 100k/day lasts | Upstash-free 500K lasts (>=2 cmd/req) |
|---|---:|---:|---|---|
| 100 | 13 | 800 | 125 min | ~5 h |
| 300 | 40 | 2,400 | 42 min | ~104 min |
| 500 | 67 | 4,000 | 25 min | ~62 min |
| 800 | 107 | 6,400 | 16 min | ~39 min |
| 1,600 | 213 | 12,800 | 8 min | ~20 min |

## Measured (local, `scripts/load/loadtest.mjs`, 60 s each, real poll intervals)
| Users | Requests | Throughput | Errors | p50 / p95 / p99 / max (ms) | API RSS | PG conns |
|---:|---:|---:|---:|---|---:|---:|
| 100 | 800 | 13.3/s | 0% | 1.3 / 2.1 / 2.7 / 34 | 148 MB | 2 |
| 300 | 2,397 | 39.9/s | 0% | 1.1 / 1.8 / 2.3 / 29 | 152 MB | 3 |
| 500 | 4,006 | 66.8/s | 0% | 0.9 / 1.7 / 2.2 / 30 | 160 MB | 3 |
| 800 | 6,400 | 106.7/s | 0% | 0.8 / 1.6 / 2.1 / 39 | 175 MB | 5 |
| 1,600 | 12,799 | 213.3/s | 0% | 0.7 / 1.4 / 2.0 / 34 | 207 MB | 4 |
Saturation probe: 1,600 users at 8x poll rate = **1,706 req/s, 0% errors, p99 4.1 ms** on one Node process (lifetime CPU average 3%).

## What this does and does not show
- Shows: the API process and a one-pool Postgres are not CPU-bound at 1,600 simulated users worth of polling on this machine. Memory is small.
- Does **not** show: Neon latency (the Singapore round trip adds tens to hundreds of ms per query and `max: 5` connections then limits throughput to roughly 5 / RTT queries/s), Neon free compute limits, tunnel/host network limits, Firebase verification cost, real handlers beyond these four routes, writes (purchases), Secret Santa, or receipt publishing. The dev-auth path **skips `getOrCreate`**, so the player-lookup fix is measured separately.
- `getOrCreate` micro-benchmark (local PG, 6,000 calls, 20 concurrent): before (check + upsert) 3,005 ops/s with ~1 row update per call; after (read by `auth_uid`) 22,077 ops/s and **0** row updates.

## Estimated safe concurrency (uncertain)
- Static delivery: not a constraint (Pages static unlimited per docs retrieved).
- API process: local evidence supports >1,600 simulated users of polling.
- **Binding constraints are external and unmeasured**: Neon free CU-hours (finding 2: the 10 s/15 s receipt loops can burn ~180 CU-h/month if 0.25 CU stays awake), Neon RTT with a 5-connection pool, host uptime. Until a staging run against a Neon **branch** from the real host, the only defensible statement is: 100-300 users plausible, 300-500 unproven, 500+ unknown, 1,600 not claimed.

## Next measurements (need approval/resources)
Run `loadtest.mjs` from a second machine against the real host behind the tunnel with a disposable Neon branch and synthetic players; record Neon CU-hours/connections in the console; repeat with the receipt loops disabled to separate their cost.

## How to reproduce
```
docker run -d --rm --name fb-loadtest-pg -e POSTGRES_PASSWORD=loadtest -e POSTGRES_DB=frostbound -p 127.0.0.1:55432:5432 postgres:16-alpine
cd apps/api && LOADTEST_DATABASE_URL=postgres://postgres:loadtest@127.0.0.1:55432/frostbound LOADTEST_USERS=1600 API_PORT=3101 node --import tsx scripts/loadtest-server.ts
node scripts/load/loadtest.mjs --url http://127.0.0.1:3101 --users 500 --seconds 60   # --speedup 8 for stress
```

## Update 2026-12-22
Real-host procedure for 100/300/500 users, pass criteria and what to record: `STAGING_AND_LOAD_PLAN.md` section 7. Still no staging or production measurement exists.
