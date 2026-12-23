# Polyfork Christmas village kit: provenance (PENDING, NOT CLEARED)

Status: **unresolved. Do not treat these models as cleared for public
redistribution until the owner confirms the points under "Missing".**

## What the repository records
- Kit: `kit-christmas-village-fbc27a`, "121 of 61 parts, packed 2026-12-10"
  (`apps/web/polyfork-source/kit-christmas-village-fbc27a/KIT.md`), page
  `https://polyfork.dev/kit/christmas-village-fbc27a`. Committed 2026-12-12
  (`b5d9cd2`). `docs/phase6-focused-environments.md` calls it "the downloaded" kit.
- The kit's `LICENSE.txt` offers the **mesh files** (`.glb` etc.) of the "free low
  poly models" under CC BY 4.0 *or* the Polyfork licence (no redistribution). The
  `.mjs` modules and any HD edition are Polyfork-licence only (no redistribution).
  Its last line mentions "after a subscription ends".
- `public/assets/polyfork/.../CREDITS.txt` lists a CC BY 4.0 credit line for 121
  glb files (each with its own `polyfork.dev/asset/...` page, including
  `terrain.glb`). **`scene.glb` (and its duplicate `kit-christmas-village-fbc27a.glb`)
  has no credit line.**
- The in-app credit (`Village3DScreen.tsx`, "3D art: Polyfork (CC BY 4.0) ...")
  already states CC BY 4.0.

## Missing (cannot be established from the repository)
1. Whether the kit was a free download or came with a paid plan or subscription.
2. Which licence (CC BY 4.0 or the Polyfork licence) was chosen when it was obtained.
3. Whether CC BY 4.0 applies to the kit's composed files (`scene.glb`, the kit
   bundle) or only to the individually listed free models.
4. A download record, receipt or account page.

## Modifications made by this project (facts, for the credit when cleared)
- `public/assets/polyfork-opt/...` are meshopt-compressed copies of the originals,
  made with `gltf-transform meshopt --level high` (`docs/phase8-performance.md`).
  The originals are unchanged in `public/assets/polyfork/`.
- Kit parts are arranged into one village layout; some are retinted or recombined in
  the scene code.

## Handling in the meantime
- `apps/web/polyfork-source/` is git-ignored (never committed).
- The production build does not ship `assets/polyfork/` (the originals), only
  `assets/polyfork-opt/` (see `apps/web/vite.config.ts`).
- Unit tests read the raw `scene.glb` for uncompressed bounds. It now lives at
  `apps/web/test/fixtures/polyfork/scene.glb` (outside `public/`, not served);
  the identical duplicate is backed up at `/home/niranjan/frostbound-review/assets-raw/`.
- CC BY wording in `CREDITS.txt` and the app is **not** changed until item 2 and 3
  are confirmed; then add "optimised (mesh-compressed) and rearranged" to both and
  add a credit line for `scene.glb`.
