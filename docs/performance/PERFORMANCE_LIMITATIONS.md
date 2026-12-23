# FrostBound performance: limitations and open items

## Hardware-dependent limits of the measurements

- This environment has no GPU. Headless Chromium rendered the village in software
  (about 6 to 20 frames a second on desktop, higher on the smaller mobile canvas),
  on a machine under load (load average about 13). Those frame times say nothing about
  real GPU or phone performance, and no hardware speed-up may be claimed from them.
- Only renderer counters (draw calls, triangles, geometries, textures, programs) are
  hardware-independent, and those are the metrics to compare before and after.
- Mobile was emulated as a 390x844 viewport with the app's own width-based tier
  choice (low tier). That is not a real phone's CPU, memory, thermal limit or GPU.
- The probe runs against the Vite dev server, so transfer sizes and load time are
  not production figures. A production-build pass is still needed.
- JS heap readings come from one sample per cell and are noisy (stage 3 read higher
  than stage 4).

## Still needing attention (from the audit, none fixed yet)

1. Triangles rise 4.3x from stage 1 to 4; the decoration layer is about 43% of stage 4.
2. The low (mobile) tier still draws 77% of the desktop triangles at stage 4.
3. 476 textures at desktop stage 4: the cause is unconfirmed.
4. 469 draw calls and 44 to 50 shader programs on desktop.
5. The render loop runs continuously; idle throttling is unevaluated.
6. Texture dimensions and compression inside the GLBs were not inspected.
7. Asset loading: 250 requests and 16 MB decoded per load in dev; caching and
   lazy-loading of non-immediate assets are unaudited.

## Constraints to keep when optimising

Preserve decoration and NPC counts, stage skies, searchlights, snow, branding
legibility, the ground ring, and the fixed camera (distance 6.2, 27 degree pitch,
42 degree field of view). Verify visually from identical camera positions, and compare
counters rather than software frame rates.
