# Deleted tracked files (audit of 2026-12-15)

145 tracked files are deleted in the working tree and not committed. **Nothing
needs restoring.** They predate the purchase receipt work, and were removed or
moved by Claude during earlier FrostBound tasks (times in UTC, from the session
logs; the last commit, `b23f3f2`, is 12 Dec 07:39).

## 136 Christmas kit files: moved, not lost

Moved on 12 Dec 10:49 from `apps/web/public/assets/polyfork/kit-christmas-village-fbc27a/`
to `apps/web/polyfork-source/kit-christmas-village-fbc27a/`, because the Polyfork
licence forbids redistribution and `public/` is served to everyone. All 136 are
byte-identical to the committed versions. The `.glb` models did not move.

**Kit information (6):** `API.md`, `KIT.md`, `LAYOUT.json`, `PARTS.json`, `TERRAIN.json`, `kit.json`

**Shared helpers (5):** `_internal/city.mjs`, `_internal/clips.mjs`, `_internal/kit.mjs`, `_internal/merge.mjs`, `_internal/stage.mjs`

**Model sources (125), each `<name>.mjs`:** a-frame-cut-tree-rack, above-ground-pool, backyard-barbecue-grill, backyard-deck-module, backyard-doghouse, backyard-garden-shed, backyard-swing-set, backyard-trampoline, big-wrapped-present, board-privacy-fence-run, broad-canopy-shade-tree, candy-cane-arch, candy-cane-path-markers, candy-shop, caroler, chain-link-fence-run, christmas-lights-shop, christmas-market-stall, christmas-yard-inflatable, clipped-boundary-hedge-run, clips, cobra-head-street-light, columnar-evergreen-shrub, curbside-mailbox, cut-fir-in-a-bucket, detached-garage, driveway-basketball-hoop, driveway-slab-tile, elf-present-carrier, elf-toy-workbench, elf-toymaker, elf-workyard-shelter, elf-wrapping-table, evergreen-door-wreath, family-crossover-suv, family-minivan, folding-lawn-chair, front-porch-bay-module, front-walk-path-run, front-yard-fir-tree, garden-birdbath, garland-lamp-post, giant-lawn-ornament-ball, gingerbread-house, hot-cocoa-stand, hung-stocking-set, hvac-condenser-unit, ice-rink-tile, icicle-light-run, kerb-storm-drain-inlet, kids-bmx-bike, kids-snow-fort, kit, landscape-block-retaining-wall, letters-to-santa-mailbox, light-up-wireframe-reindeer, little-free-library-post, merge, mrs-claus, municipal-snowplough-truck, neighborhood-child, netted-tree-bundle, north-pole-lane-tile, north-pole-sign-post, north-pole-treat-table, open-carport, ornament-shop, ornamental-front-yard-tree, pair-of-ice-skates, parent-with-cut-tree, park-drinking-fountain, park-picnic-shelter, picket-fence-run, playground-roundabout, playground-slide, ploughed-snowbank-run, porch-front-cottage, porch-rail-garland-run, puffy-coat-kid, push-lawn-mower, raked-leaf-pile, reindeer, reindeer-stable, residential-street-tile, riding-lawn-tractor, rink-board-run, roll-out-wheelie-bin, rolled-kerb-run, roof-snow-blanket-run, roofline-string-light-run, sack-of-toys, sandbox, santa, santas-sleigh, santas-workshop, sidewalk-slab-tile, single-storey-ranch-house, skateboard, snow-shovel, snowball-pile, snowman, snowy-owl, split-level-house, spring-rider, stage, street-sign-post, suburban-pickup-truck, suburban-resident, teeter-totter, terrain, timber-utility-pole, townhouse-row-unit, toy-shelf, tree-lot-stand, tree-netting-baler, trimmed-foundation-shrub, two-seat-toboggan, two-storey-family-house, village-christmas-tree, window-candle, wooden-runner-sled, wrapped-present-pile, yard-fence-gate-bay, yard-sign, yellow-school-bus

## 9 components: replaced

Paths are under `apps/web/src/`. Nothing references any of them.

| File                                       | Removed      | During                  | Replaced by                               |
| ------------------------------------------ | ------------ | ----------------------- | ----------------------------------------- |
| `features/activities/ActivitiesPanel.tsx`  | 13 Dec 08:24 | daily-quest system      | quest panel in the 3D village             |
| `features/activities/ActivitiesScreen.tsx` | 13 Dec 08:24 | daily-quest system      | same                                      |
| `features/activities/activities.css`       | 13 Dec 08:24 | daily-quest system      | same                                      |
| `features/activities/activities.test.tsx`  | 13 Dec 08:24 | daily-quest system      | test of the removed screen                |
| `features/activities/activitiesStore.ts`   | 13 Dec 08:24 | daily-quest system      | same                                      |
| `showcase/ActivitiesPreview.tsx`           | 13 Dec 08:24 | daily-quest system      | development preview of the removed screen |
| `features/playerSpaces/CottageScreen.tsx`  | 13 Dec 12:15 | 3D cottage              | `features/cottage/`                       |
| `features/market/MarketPanel.tsx`          | 13 Dec 12:42 | Snowflakes-only economy | the five Snowflake shops                  |
| `features/market/MarketPanel.test.tsx`     | 13 Dec 12:42 | Snowflakes-only economy | test of the removed panel                 |

## Effect on the app

None found: no imports or links to the removed paths, the served models are
unchanged, and typecheck, build and the browser suite pass. The old screens were
not compared with their replacements feature by feature.

## Before any commit

- `apps/web/polyfork-source/` is **not** in `.gitignore`, so `git add -A` would
  commit the licensed sources again. Add it first.
- Those sources are already in commit `b5d9cd2` on `origin/main`. The GitHub
  repository is private; do not make it public without rewriting that history.

To bring one component back later: `git restore <path>`.
