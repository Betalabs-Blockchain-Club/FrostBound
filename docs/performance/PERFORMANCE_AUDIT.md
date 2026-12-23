# FrostBound 3D village: performance audit (phase 1, measurements only)

Status: **audit and baseline only. No rendering code has been changed.**
The only change to the repository for this phase is an opt-in probe at the end of
`apps/web/e2e/village.spec.ts` (`perf probe: stage N`, runs only with
`PERF_BASELINE=<dir>`).

## How it was measured

- Probe: `PERF_BASELINE=<dir> npx playwright test --workers=1 -g "perf probe"`.
  For each stage (1 to 4) on `desktop-chromium` (1440x1000) and `mobile-chromium`
  (390x844) it waits for the village, lets the crowd settle for 20 s, then samples
  12 s of frames and reads `renderer.info` through the existing `fb:perf` hook.
- **All numbers come from software-rendered headless Chromium on a busy CPU
  (load average about 13), against the Vite dev server.** Frame times
  (50 to 467 ms) are not GPU performance and must not be read as FPS on a phone or a
  desktop GPU. Draw calls, triangles, geometry and texture counts are renderer
  counters and do not depend on the GPU. Transfer sizes are dev-server sizes
  (unminified, uncompressed), not production sizes.
- Raw results: `/home/niranjan/frostbound-review/perf/before/*.json`
  (`summ.py` prints the table).

## Baseline (before any optimisation)

| Project | Stage | Load s | Frame p50 ms | p95 ms | Draw calls | Triangles | Geometries | Textures | Programs | Heap MB |
|---|---|---|---|---|---|---|---|---|---|---|
| desktop | 1 | 8.2 (cold) | 167 | 250 | 176 | 108,917 | 289 | 42 | 44 | 111 |
| desktop | 2 | 2.4 | 183 | 300 | 282 | 217,334 | 290 | 157 | 45 | 131 |
| desktop | 3 | 2.1 | 217 | 300 | 355 | 346,921 | 369 | 253 | 47 | 218 |
| desktop | 4 | 2.2 | 167 | 467 | 469 | 464,704 | 407 | 476 | 50 | 149 |
| mobile | 1 | 3.0 | 50 | 83 | 104 | 69,138 | 122 | 20 | 21 | 109 |
| mobile | 2 | 2.2 | 67 | 100 | 164 | 149,792 | 164 | 89 | 23 | 126 |
| mobile | 3 | 2.2 | 100 | 167 | 212 | 263,895 | 195 | 139 | 26 | 136 |
| mobile | 4 | 2.4 | 133 | 217 | 255 | 357,701 | 206 | 145 | 29 | 208 |

Canvas: 1440x1000 (desktop) and 390x844 (mobile) at devicePixelRatio 1 (the test
browsers use DPR 1, so the DPR cap in `graphics.ts` was not exercised).
Requests: 250 per page load; 16.5 MB decoded on desktop (dev server).

## What the code already does well (verified by reading it)

- Static village is baked and compressed: `polyfork-opt/.../scene.glb` is 4.5 MB
  against 36.9 MB for the raw scene; `bakeStatic.ts` merges static meshes
  (`baked-static`: 76 meshes carrying about 220k triangles).
- Crowd (`npc/Villagers.tsx`, `npc/lightCrowd.ts`): frustum culling, a capped pool of
  full skinned bodies chosen by distance (`FULL_BODIES`, `FULL_RANGE = 36`), animation
  throttled to every 3rd or 4th frame beyond 25 and 50 units, and an instanced
  "light crowd" of baked poses for everyone farther away.
- Quality tiers (`graphics.ts`): low, medium, high change DPR cap, shadows, shadow
  map size, snow density and forest share; `PerformanceMonitor` steps the tier down
  when frames stay slow. Canvas has `antialias: false`.
- Decorations are mostly instanced (37 of 49 decoration meshes in stage 4).

## Findings (ranked by measured cost)

1. **Triangle count grows 4.3x from stage 1 to 4 (109k to 465k).** In stage 4 the
   scene breakdown is: `baked-static` 220k, `decorations` 200k (49 meshes), `Group`
   (crowd and props) 94k, `AuxScene` 93k. Decorations are only 49 draw
   calls but about 43% of triangles. These counts are before frustum culling, so
   what a given camera submits is lower. Candidate: geometry LOD for distant
   decoration instances (not yet examined in `decor/DecorationLayer.tsx`).
2. **The mobile tier barely reduces geometry.** Stage 4 mobile still has 358k
   triangles (77% of desktop). The low tier trims trees (0.6), snow and DPR, but
   not decorations. Candidate: a distance or tier LOD on the decoration layer.
3. **Texture count grows from 42 to 476 on desktop (20 to 145 on mobile).** The cause
   is **not yet confirmed**. Hypotheses to check before changing anything: per-skeleton
   bone textures of skinned bodies (three.js counts each as a texture), per-sign canvas
   textures in `branding/signs.ts`, and per-material copies in `Villagers.tsx`
   (`material.clone()` per body). Only branding and a few glow textures use
   `CanvasTexture` (`signs.ts`, `Searchlights.tsx`, `Atmosphere.tsx`), so branding is
   the first thing to rule in or out. Memory impact has not been measured.
4. **Draw calls: 469 on desktop stage 4.** 530 non-instanced meshes sit under `Group`
   (crowd, props) and 202 meshes in `stage-extras` (5,981 triangles). Merging
   `stage-extras` or sharing materials could cut calls; materials number 303 for 407
   geometries.
5. **Shader programs: 44 to 50 on desktop.** More than a village this uniform should
   need; likely from per-material variants (transparent clones, fog or no fog).
   Compile cost matters for load time, not steady frame time.
6. **Heap 109 to 218 MB.** Stage 3 desktop (218 MB) is higher than stage 4 (149 MB),
   which suggests garbage-collection timing rather than a real difference. One
   reading per cell: not reliable enough to act on.
7. **Cold load 8.2 s vs about 2.2 s warm** (software GL, dev server, first compile).
   Not representative of production.

## Not measured yet

- GPU time, real FPS, or GPU memory: impossible in this environment.
- Per-frame JavaScript cost split (the code has a DEV-only `stepCost`; not read).
- Per-frame allocations and raycasts in `Village3DScreen.tsx` (the camera pull-in
  raycast was already removed in the last task).
- Texture dimensions inside the GLBs (needs a GLB inspection pass).
- Production build transfer sizes and caching.
- Idle behaviour: the scene renders every frame; whether an "on demand" loop is
  acceptable with the snow, NPC and ring animations was not evaluated.

## Proposed phases (not started)

1. Confirm what the 476 textures are; share or atlas them if they are signs.
2. Distance or tier LOD for decoration instances; verify with identical-camera
   screenshots that nothing near the player changes.
3. Merge `stage-extras` and unify material variants to reduce draw calls and programs.
4. Per-tier effect update rates (snow, searchlights) and a production-build
   measurement pass.
