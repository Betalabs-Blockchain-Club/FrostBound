# Phase 8: 3D asset acquisition proposal

Status: **approved and implemented 2026-12-12.** Wave 1 and the Kenney skies (day, morning, night) are
in `apps/web/public/assets/external/`, listed in `apps/web/asset-catalogue/catalogue.json`. The `.mjs`
sources moved to `apps/web/polyfork-source/`. The text below is the original proposal.

## Summary

- The best source is **Polyfork's other free kits**, which were not in the four requested
  sources. They share the village's style: flat-shaded vertex colours, no textures.
- The four requested sources fill what Polyfork lacks: fireplace, open book, telescope, trophy, sky.
- Wave 1 is 23 GLBs, about **1.7 MB** and **14,300 triangles** before repeats.
- ambientCG is not recommended: its photographic skies and PBR materials clash with the art.

## 1. Recommended assets (wave 1)

Ranked by visual fit, compatibility, licence safety and usefulness. All are GLB (no conversion),
downloadable without an account.

Polyfork licence: each mesh is `CC-BY-4.0 OR LicenseRef-Polyfork`, seen on each asset page.
We host the files ourselves, so we take CC BY 4.0 and credit them
(`<Name> by Polyfork (<asset page>), CC BY 4.0`). See https://polyfork.dev/licensing.
Polyfork URL: `https://polyfork.dev/asset/<slug>` (live preview), file `https://polyfork.dev/cdn/<slug>.glb`.

| Rank | Asset                 | Slug / ID                     | Tris  | KB  | Location                  |
| ---- | --------------------- | ----------------------------- | ----- | --- | ------------------------- |
| 1    | Porch Log Cabin       | `porch-log-cabin-d2f3ef`      | 2,060 | 237 | Cottage choice            |
| 1    | Alpine Chalet (snowy) | `alpine-chalet-47d59e`        | 1,742 | 201 | Cottage choice            |
| 2    | Stone Well            | `stone-well-b2dfcd`           | 600   | 71  | Wishing Well              |
| 2    | Camp Notice Board     | `camp-notice-board-c0be42`    | 642   | 101 | Quest / leaderboard board |
| 2    | Split-Log Bench       | `split-log-bench-289780`      | 686   | 80  | Village paths, rink       |
| 2    | Stone-Ring Campfire   | `stone-ring-campfire-8a0c6f`  | 741   | 105 | Village square            |
| 2    | Snow-Laden Spruce     | `snow-laden-spruce-36716e`    | 765   | 124 | Scene edges               |
| 3    | Plain Wall Segment    | `plain-wall-segment-143b6d`   | 272   | 33  | Cottage interior          |
| 3    | Oak Plank Floor Tile  | `oak-plank-floor-tile-70ee12` | 324   | 39  | Cottage interior          |
| 3    | Interior Door Leaf    | `interior-door-leaf-a02f28`   | 402   | 49  | Cottage interior          |
| 3    | Bed                   | `bed-6e10e8`                  | 550   | 65  | Cottage interior          |
| 3    | Sofa                  | `sofa-9c0e7e`                 | 480   | 58  | Cottage interior          |
| 3    | Lounge Armchair       | `lounge-armchair-5a72ca`      | 460   | 56  | Cottage interior          |
| 3    | Dining Table          | `dining-table-7af83a`         | 228   | 28  | Cottage interior          |
| 3    | Dining Chair          | `dining-chair-530532`         | 530   | 63  | Cottage interior          |
| 3    | Area Rug              | `area-rug-5c56e2`             | 392   | 46  | Cottage interior          |
| 3    | Alcove Bookcase       | `alcove-bookcase-83894d`      | 520   | 62  | Cottage interior          |
| 3    | Table Lamp            | `table-lamp-e25998`           | 522   | 61  | Cottage interior          |
| 3    | Office Desk           | `office-desk-021eb3`          | 280   | 34  | Diary desk                |

Gap fillers from Poly Pizza, all CC0 1.0 (no attribution required).
Page `https://poly.pizza/m/<id>`, preview `https://static.poly.pizza/<file>.webp`.

| Asset     | Author       | ID           | Preview file                           | Tris | KB  | Location       |
| --------- | ------------ | ------------ | -------------------------------------- | ---- | --- | -------------- |
| Fireplace | Quaternius   | `nzxZYIOCIr` | `7841807d-cab9-46e2-95c2-1ca0bbee5736` | 360  | 18  | Cottage hearth |
| Open Book | Quaternius   | `JEDMpG0UIR` | `64810c3b-57be-44be-aaba-926b56a0cebc` | 464  | 25  | Diary          |
| Telescope | CreativeTrio | `RjyTCQvA8b` | `2c0070d8-e239-4a8f-939f-be5b2007ce93` | 734  | 63  | Observatory    |
| Trophy    | CreativeTrio | `fLy8KmmD1t` | `b56b0827-c9f6-46e6-9a5d-160225686ee7` | 518  | 44  | Leaderboard    |

Sky (manual download): **Kenney Skyboxes**, https://kenney.nl/assets/skyboxes, CC0, 5 skies,
preview https://kenney.nl/media/pages/assets/skyboxes/30f1f43340-1784123464/preview.png.
Use one night sky and one day sky. File format, resolution and size are unverified.

Reused from the existing kit instead of acquiring: indoor tree, stockings, wreath, gifts,
candles, fences, paths, reindeer, market stalls, lanterns.

### Known compromises

- The Polyfork interior parts (Open Plan kit) are **modern**: cream sofa and bed, plain white
  walls. Warmth has to come from existing Christmas dressing and, if needed, recolouring.
- The Open Plan kit page shows "Stage: parts", so it may still be in progress. Its cover image
  looks like a concept render; judge the individual part previews.
- The Porch Log Cabin has no snow. The kit's `roof-snow-blanket-run.glb` may dress it.
- The Quaternius fireplace is plain grey and needs a tint and a flame.

### Wave 2 (optional)

| Asset                                            | Source                                                                                 | Licence   | Note                                                |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- | --------- | --------------------------------------------------- |
| Open Kitchen Shelf, Kitchen Island, Wooden Crate | Polyfork (`open-kitchen-shelf-f751de`, `kitchen-island-47f4c8`, `wooden-crate-e46521`) | CC BY 4.0 | Shop interiors; 1,438 tris, 171 KB                  |
| Telegraph and Post Office                        | Polyfork (`telegraph-and-post-office-71d3ff`)                                          | CC BY 4.0 | Western look; 1,232 tris, 147 KB                    |
| Holiday Kit                                      | https://kenney.nl/assets/holiday-kit                                                   | CC0       | More snowy cabin variants; brighter palette; manual |
| Food Kit                                         | https://kenney.nl/assets/food-kit                                                      | CC0       | Sweets and jars for shelves; manual                 |

## 2. Assets requiring manual download

- **Kenney** (Skyboxes, and Holiday/Food Kit if wanted): download through the browser. The
  link is session-gated, so zip sizes could not be read.
- **Sketchfab** items below, after signing in.

## 3. Assets requiring payment or account access

No wave 1 asset needs either.

| Asset                                                                                                                     | Author      | Licence   | Access       | Note                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------- | ----------- | --------- | ------------ | ------------------------------------------------------------------------------------------------- |
| [Log Cabin](https://sketchfab.com/3d-models/log-cabin-90b3e4f6f3fc42d89c70e78b87958370)                                   | crisplay    | CC BY 4.0 | Free account | 2,482 tris, 203 KB; attractive alternate cabin                                                    |
| [Welcome to the Observatory](https://sketchfab.com/3d-models/welcome-to-the-observatory-258ad7a70f204856b2de319d2756383e) | XelaDoesArt | CC BY 4.0 | Free account | 1,988 tris, 2.4 MB, 2048 textures                                                                 |
| [Village Hearth](https://sketchfab.com/3d-models/village-hearth-low-poly-medieval-cc0-1b9b17a3cb0f44dd9141e70fba061c71)   | Avramania   | CC0       | Free account | Nicer than the wave 1 fireplace; AI-assisted, some of the author's models start from Tripo meshes |

Also not needed: Polyfork kit zips (free account) and HD editions ($15/month).

## 4. Rejected assets and reasons

| Asset                                                                                   | Reason                                                     |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| ambientCG skies (`EveningSkyHDRI042A`, `DayEnvironmentHDRI067`)                         | Photographic landscapes behind low-poly art                |
| ambientCG materials (`Snow014`, `Ice002`, `Wood095`)                                    | PBR textures against untextured vertex colour; 4-7 MB each |
| Kenney Furniture Kit                                                                    | Bright modern second furniture style; duplicates Open Plan |
| Quaternius bed, sofa, desk, bookcase, counter                                           | Darker second style; bed 4,712 and bookcase 10,948 tris    |
| J-Toastie Park Info Board (CC BY 3.0)                                                   | Camp Notice Board fills the role in-style                  |
| Kenney Survival, Fantasy Town, Mini Forest, Nature, Mini Shop, Building, Graveyard kits | Duplicates, off-theme or palette clash                     |
| Polyfork Bar Counter Run                                                                | Saloon style with a bottle on the counter                  |
| Sketchfab Post Office (YolandaX)                                                        | Miniature on a base plate; the mailbox already serves      |
| Sketchfab wishing well, medieval post office, notice board                              | "Free Standard" licence                                    |
| Sketchfab claralotte27 Log Cabin, old US mailbox                                        | NonCommercial                                              |

## 5. Proposed directory structure

```
apps/web/public/assets/
  polyfork/                        original kit, unchanged
  external/                        approved files only, never whole zips
    CREDITS.txt
    polyfork/<kit>/<slug>.glb
    poly-pizza/<author>/<slug>.glb
    kenney/<pack>/...              keep each pack's Textures/ and License.txt
    sketchfab/<author>/<slug>.glb
apps/web/asset-catalogue/
  catalogue.json                   not served
apps/web/src/shared/assetUrls.ts   id -> URL, used by village and cottage preview
```

Catalogue entry:

```json
{
  "id": "pf-stone-well",
  "name": "Stone Well",
  "author": "Polyfork",
  "source": "https://polyfork.dev/asset/stone-well-b2dfcd",
  "license": "CC-BY-4.0",
  "attribution": "Stone Well by Polyfork (https://polyfork.dev/asset/stone-well-b2dfcd), CC BY 4.0",
  "file": "external/polyfork/cozy-farm/stone-well-b2dfcd.glb",
  "preview": "https://polyfork.dev/asset/stone-well-b2dfcd",
  "environment": ["wishing-well"],
  "downloadStatus": "proposed",
  "optimizationStatus": "not-started",
  "sha256": null,
  "modified": false
}
```

A unit test should check that every downloaded entry's file exists, matches its hash, stays under
a size cap, and that every CC BY entry appears in `CREDITS.txt`.

## 6. Estimated sizes and performance impact

| Set                           | Files  | Size             | Triangles (one of each) |
| ----------------------------- | ------ | ---------------- | ----------------------- |
| Polyfork cottage interior     | 12     | 0.59 MB          | 4,960                   |
| Polyfork cabins               | 2      | 0.44 MB          | 3,802                   |
| Polyfork landmarks and spruce | 5      | 0.48 MB          | 3,434                   |
| Poly Pizza gap fillers        | 4      | 0.15 MB          | 2,076                   |
| **Wave 1**                    | **23** | **about 1.7 MB** | **about 14,300**        |

For scale, `scene.glb` is 38.7 MB and 279,000 triangles. Files load only with the view that uses
them. A furnished room with repeated wall and floor tiles is estimated at 20,000-25,000 triangles.
Draw calls matter more than triangles: merge the static shell.

## 7. Next implementation steps (after approval)

1. Download the approved GLBs into `external/`; record hashes; keep licence text.
2. Inspect each file: bounding box, materials, pivot, textures. Report anything off-style.
3. Normalise scale per asset; for external files set roughness 0.85 and metalness 0.
4. Compress only files that need it (`npx @gltf-transform/cli`, meshopt, no new dependency).
5. Add the catalogue, its test, `CREDITS.txt` and an in-app credits link.
6. Add the shared URL resolver. Today `FocusedEnvironmentPlacement` and
   `CottageModelPreview.tsx` each build Polyfork-only paths.
7. Fix retry so it clears every URL in a composition (`Village3DScreen.tsx:987`), and preload
   the interior's list.
8. Integrate in order: landmarks, cabin variants, cottage interior (a new focused view that keeps
   the existing exterior, ownership and decoration APIs).
9. Run tests, lint, typecheck, build and Playwright.

## Existing licensing issue (independent of Phase 8)

- `apps/web/public/assets/polyfork/` holds 130 `.mjs` source modules. The kit's `LICENSE.txt`
  puts them under the Polyfork licence only, which bans redistribution. Vite copies `public/`
  into the build, so a deployed site would serve them to anyone. No app code imports them.
  Fix: move them (and `_internal/`) out of `public/`, keeping them in the repository.
- No Polyfork credit appears in the app. Add the CC BY credit lines.
- The repository is private. Making it public would also redistribute the `.mjs` files.

## Not verified

- Scale, pivots, materials and textures inside any new file.
- Kenney zip sizes and file names.
- That the Poly Pizza uploader accounts belong to the named authors beyond their profile links.
- Sketchfab originality (no reverse search).
