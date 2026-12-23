# Phase 8 — 3D performance

Measured with the opt-in profiling probe (`PERF=1 npx playwright test -g "profile the village"`,
`PERF_TIER=high|low` to force a graphics tier). The browser is headless Chromium with **software
rendering** (SwiftShader), so frame times are only a relative guide; draw calls, triangles, memory and
transfer size are exact.

## Before and after

| Metric (desktop 1440×1000) | Before | After |
|---|---|---|
| Draw calls, high tier | 1,734 | 537 |
| Draw calls, low tier | 720 | 293 |
| Draw calls, mobile viewport (auto tier) | 318 | 184 |
| Materials in scene (high) | 481 | 87 |
| JS heap, high tier | 233 MB | 142 MB |
| Transferred on first load | 61.5 MB | 22.8 MB |
| Mean frame, mobile viewport (software GL) | 239 ms | 124 ms |
| `dist/` size | 138 MB | 32 MB |

Triangle counts are about the same (high: 567k → 576k, noise from which frame is sampled): this pass
cut draw calls, memory and download size, not geometry. Frame time under software rendering varied by
more than the changes did on desktop, so no FPS gain is claimed there.

## What changed

1. **Static batching** (`village3d/bakeStatic.ts`): static, opaque meshes that share a material are
   merged into one mesh per 20-unit grid cell, so frustum culling still works. Animated nodes,
   skinned, instanced, transparent and walking figures are left alone. The originals are hidden (and
   shown again by `unhideBaked`) so navigation, bounds and stage rebuilds are unchanged.
2. **Compressed models**: the kit models are quantised and meshopt-compressed into
   `public/assets/polyfork-opt/` (70 MB → 9.9 MB; the village scene 38.7 MB → 4.7 MB). The scene
   has no textures, so this is all geometry. The originals in `public/assets/polyfork/` remain the
   source of truth (the layout tests measure them) and are not shipped in `dist/`.
3. Earlier in this phase: adaptive Low/Medium/High graphics tiers (`village3d/graphics.ts`).

## Regenerating the compressed copies

```sh
npm install --no-save @gltf-transform/cli
cd apps/web/public/assets/polyfork/kit-christmas-village-fbc27a
for f in *.glb; do
  npx gltf-transform meshopt "$f" "../../polyfork-opt/kit-christmas-village-fbc27a/$f" --level high
done
```

`compressedModels.test.ts` fails if a model has no compressed copy.

## Remaining bottlenecks

- The village scene is still ~2,300 nodes and 250k+ triangles; the next step is LODs or hiding
  distant props, which changes what is drawn and was not attempted.
- Shadow pass doubles draw calls on High; Low has none.
- `three`/`drei` make up the 1.6 MB village chunk (already lazy-loaded).
- Real-device Android numbers were not measured: only headless software rendering was available.
