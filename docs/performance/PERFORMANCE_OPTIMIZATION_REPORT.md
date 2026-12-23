# FrostBound performance optimisation report

## Status

**No optimisation has been implemented yet.** Phase 1 (audit and baseline) is done;
see `PERFORMANCE_AUDIT.md` for the findings and baseline table. The "after"
column below is therefore empty, and nothing here claims an improvement.

## Exact changes so far

| File | Change |
|---|---|
| `apps/web/e2e/village.spec.ts` | Appended an opt-in `perf probe: stage N` test, registered only when `PERF_BASELINE=<dir>` is set. It records load time, frame-time p50/p95/max, calls, triangles, geometries, textures, programs, JS heap, request count and bytes, and canvas size, and writes one JSON per stage and project. |

No rendering, NPC, decoration, lighting, camera or gameplay code was touched in this
phase. The camera work from the previous task (fixed distance 6.2, no entry shot,
no wall pull-in) is separate and is included in the baseline.

## Before / after

| Metric | Before (see audit) | After |
|---|---|---|
| Draw calls (desktop stage 1 to 4) | 176, 282, 355, 469 | not measured |
| Triangles (desktop stage 1 to 4) | 109k, 217k, 347k, 465k | not measured |
| Draw calls (mobile stage 1 to 4) | 104, 164, 212, 255 | not measured |
| Triangles (mobile stage 1 to 4) | 69k, 150k, 264k, 358k | not measured |
| Textures (desktop stage 4) | 476 | not measured |

Re-run for the "after" numbers:
`PERF_BASELINE=/home/niranjan/frostbound-review/perf/after npx playwright test --workers=1 -g "perf probe"`
then `python3 /home/niranjan/frostbound-review/perf/summ.py <dir>`.

## Not yet done (all of items 3 to 9 of the brief)

Geometry LOD, draw-call reduction, texture audit and compression, per-tier effect
rates, identical-camera before/after screenshots, and stage-transition disposal
checks. None were started, so none are verified.

## Verification of this phase

- `tsc`, ESLint and Prettier were clean after adding the probe.
- The probe passed 8 of 8 (4 stages, desktop and mobile). It is software-rendered
  Chromium: the counters are valid, the frame times are not GPU frame rates.
- Nothing is committed, pushed or deployed.
