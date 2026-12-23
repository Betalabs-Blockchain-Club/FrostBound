# Polyfork asset attribution mapping

Status: **licence UNRESOLVED for every file** (see `docs/polyfork-provenance.md`; no acquisition record exists).
CREDITS.txt lists CC BY 4.0 lines, but a line is not proof the CC BY option was the one obtained.

All 122 optimised files in `apps/web/public/assets/polyfork-opt/kit-christmas-village-fbc27a/` were produced from the
originals by gltf-transform (meshopt compression, texture/quantisation changes) per `docs/phase8-performance.md`.
Every one of them is therefore a **modified** copy; this is not yet disclosed in CREDITS.txt or the in-app credit.
`polyfork-opt/` is untracked in Git; originals are tracked.

Totals: raw 72,565,548 bytes, optimised 10,087,820 bytes. 121 files have a CREDITS.txt line; `scene.glb` has none.
`scene.glb` is the composed village (the kit's canonical scene); whether CC BY covers composed files is unresolved.

## Where the raw and optimised scenes live

| File | Location | Served publicly? |
|---|---|---|
| Optimised scene (4,733,208 B) | `apps/web/public/assets/polyfork-opt/kit-christmas-village-fbc27a/scene.glb` (loaded at `Village3DScreen.tsx:181`) | Yes, and in `dist/` |
| Raw original scene (38,717,044 B, SHA-256 `baf28257…dd03d`) | `apps/web/test/fixtures/polyfork/scene.glb`, test-only (`locations.test.ts`, `testTown.ts`, `compressedModels.test.ts`) | **No**; no longer under `public/` |
| Raw duplicate `kit-christmas-village-fbc27a.glb` (identical bytes, same SHA-256) | External backup `/home/niranjan/frostbound-review/assets-raw/kit-christmas-village-fbc27a.glb` | No |

The other 121 raw part GLBs remain under `public/assets/polyfork/…` (tests read them; the build removes that
directory from `dist/`). Raw and fixture files are tracked/untracked per Git status; nothing was committed.

Columns: original | optimised | size raw → optimised (bytes) | source files naming it | attribution coverage | licence status

| Original | Optimised | Bytes | Referenced by | Attribution | Licence |
|---|---|---|---|---|---|
| a-frame-cut-tree-rack.glb | polyfork-opt/…/a-frame-cut-tree-rack.glb | 85,932 → 17,628 | environmentCompositions.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| above-ground-pool.glb | polyfork-opt/…/above-ground-pool.glb | 90,364 → 18,348 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| backyard-barbecue-grill.glb | polyfork-opt/…/backyard-barbecue-grill.glb | 90,052 → 19,732 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| backyard-deck-module.glb | polyfork-opt/…/backyard-deck-module.glb | 111,048 → 18,808 | roomCompositions.ts | CREDITS.txt line present | unresolved |
| backyard-doghouse.glb | polyfork-opt/…/backyard-doghouse.glb | 70,792 → 13,924 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| backyard-garden-shed.glb | polyfork-opt/…/backyard-garden-shed.glb | 114,240 → 21,140 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| backyard-swing-set.glb | polyfork-opt/…/backyard-swing-set.glb | 73,388 → 14,804 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| backyard-trampoline.glb | polyfork-opt/…/backyard-trampoline.glb | 68,760 → 14,024 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| big-wrapped-present.glb | polyfork-opt/…/big-wrapped-present.glb | 97,308 → 20,240 | DecorationLayer.tsx, RoomEnvironment.tsx, environmentCompositions.ts, roomCompositions.ts, stages.ts | CREDITS.txt line present | unresolved |
| board-privacy-fence-run.glb | polyfork-opt/…/board-privacy-fence-run.glb | 70,440 → 14,080 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| broad-canopy-shade-tree.glb | polyfork-opt/…/broad-canopy-shade-tree.glb | 52,860 → 15,440 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| candy-cane-arch.glb | polyfork-opt/…/candy-cane-arch.glb | 109,620 → 22,616 | DecorationLayer.tsx, environmentCompositions.ts, townPlan.ts, townScene.ts | CREDITS.txt line present | unresolved |
| candy-cane-path-markers.glb | polyfork-opt/…/candy-cane-path-markers.glb | 85,284 → 15,632 | DecorationLayer.tsx, environmentCompositions.ts, roomCompositions.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| candy-shop.glb | polyfork-opt/…/candy-shop.glb | 220,856 → 39,816 | ShopPanel.tsx, ShopScene.tsx, destinations.ts, environmentCompositions.ts, environments.test.ts, environments.ts, focusedEnvironments.ts, localities.ts, locations.ts, products.ts, script.ts, shops.test.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| caroler.glb | polyfork-opt/…/caroler.glb | 1,912,888 → 263,732 | Villagers.tsx, cast.ts, population.ts, products.ts, roomCompositions.ts, townScene.ts | CREDITS.txt line present | unresolved |
| chain-link-fence-run.glb | polyfork-opt/…/chain-link-fence-run.glb | 66,848 → 12,580 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| christmas-lights-shop.glb | polyfork-opt/…/christmas-lights-shop.glb | 286,184 → 53,004 | focusedEnvironments.ts, locations.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| christmas-market-stall.glb | polyfork-opt/…/christmas-market-stall.glb | 348,568 → 72,792 | DecorationLayer.tsx, environmentCompositions.ts, focusedEnvironments.ts, locations.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| christmas-yard-inflatable.glb | polyfork-opt/…/christmas-yard-inflatable.glb | 210,584 → 44,068 | DecorationLayer.tsx, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| clipped-boundary-hedge-run.glb | polyfork-opt/…/clipped-boundary-hedge-run.glb | 61,328 → 14,960 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| cobra-head-street-light.glb | polyfork-opt/…/cobra-head-street-light.glb | 54,592 → 10,988 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| columnar-evergreen-shrub.glb | polyfork-opt/…/columnar-evergreen-shrub.glb | 51,592 → 14,724 | CottageModelPreview.tsx, products.ts | CREDITS.txt line present | unresolved |
| curbside-mailbox.glb | polyfork-opt/…/curbside-mailbox.glb | 45,780 → 11,908 | environmentCompositions.ts | CREDITS.txt line present | unresolved |
| cut-fir-in-a-bucket.glb | polyfork-opt/…/cut-fir-in-a-bucket.glb | 89,932 → 21,044 | CottageModelPreview.tsx, products.ts, roomCompositions.ts, stages.ts | CREDITS.txt line present | unresolved |
| detached-garage.glb | polyfork-opt/…/detached-garage.glb | 81,700 → 15,312 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| driveway-basketball-hoop.glb | polyfork-opt/…/driveway-basketball-hoop.glb | 78,924 → 19,448 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| driveway-slab-tile.glb | polyfork-opt/…/driveway-slab-tile.glb | 38,780 → 7,300 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| elf-present-carrier.glb | polyfork-opt/…/elf-present-carrier.glb | 1,911,948 → 250,208 | products.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| elf-toy-workbench.glb | polyfork-opt/…/elf-toy-workbench.glb | 110,344 → 27,032 | stages.ts | CREDITS.txt line present | unresolved |
| elf-toymaker.glb | polyfork-opt/…/elf-toymaker.glb | 1,933,224 → 262,320 | Villagers.tsx, products.ts, stages.ts | CREDITS.txt line present | unresolved |
| elf-workyard-shelter.glb | polyfork-opt/…/elf-workyard-shelter.glb | 247,084 → 46,252 | stages.ts | CREDITS.txt line present | unresolved |
| elf-wrapping-table.glb | polyfork-opt/…/elf-wrapping-table.glb | 96,712 → 22,712 | roomCompositions.ts, stages.ts | CREDITS.txt line present | unresolved |
| evergreen-door-wreath.glb | polyfork-opt/…/evergreen-door-wreath.glb | 96,560 → 23,668 | CottageModelPreview.tsx, products.ts, stages.ts | CREDITS.txt line present | unresolved |
| family-crossover-suv.glb | polyfork-opt/…/family-crossover-suv.glb | 294,648 → 41,368 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| family-minivan.glb | polyfork-opt/…/family-minivan.glb | 206,432 → 35,824 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| folding-lawn-chair.glb | polyfork-opt/…/folding-lawn-chair.glb | 72,924 → 17,284 | roomCompositions.ts | CREDITS.txt line present | unresolved |
| front-porch-bay-module.glb | polyfork-opt/…/front-porch-bay-module.glb | 197,276 → 33,128 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| front-walk-path-run.glb | polyfork-opt/…/front-walk-path-run.glb | 30,376 → 6,324 | environmentCompositions.ts | CREDITS.txt line present | unresolved |
| front-yard-fir-tree.glb | polyfork-opt/…/front-yard-fir-tree.glb | 109,520 → 25,736 | CottageModelPreview.tsx, DecorationLayer.tsx, environmentCompositions.ts, products.ts, townPlan.test.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| garden-birdbath.glb | polyfork-opt/…/garden-birdbath.glb | 64,956 → 18,888 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| garland-lamp-post.glb | polyfork-opt/…/garland-lamp-post.glb | 95,636 → 20,276 | Village3DScreen.tsx, environmentCompositions.ts, itemLooks.ts, roomCompositions.ts, townPlan.ts, townScene.ts | CREDITS.txt line present | unresolved |
| giant-lawn-ornament-ball.glb | polyfork-opt/…/giant-lawn-ornament-ball.glb | 85,136 → 19,068 | DecorationLayer.tsx, environmentCompositions.ts, itemLooks.ts, stages.ts | CREDITS.txt line present | unresolved |
| gingerbread-house.glb | polyfork-opt/…/gingerbread-house.glb | 103,728 → 21,356 | DecorationLayer.tsx, environmentCompositions.ts, products.ts, stages.ts | CREDITS.txt line present | unresolved |
| hot-cocoa-stand.glb | polyfork-opt/…/hot-cocoa-stand.glb | 244,736 → 57,340 | destinations.ts, environmentCompositions.ts, environments.test.ts, environments.ts, focusedEnvironments.ts, index.tsx, localities.ts, locations.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| hung-stocking-set.glb | polyfork-opt/…/hung-stocking-set.glb | 172,908 → 41,744 | environmentCompositions.ts, itemLooks.ts, products.ts, roomCompositions.ts, stages.ts | CREDITS.txt line present | unresolved |
| hvac-condenser-unit.glb | polyfork-opt/…/hvac-condenser-unit.glb | 58,408 → 13,296 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| ice-rink-tile.glb | polyfork-opt/…/ice-rink-tile.glb | 71,936 → 11,484 | environmentCompositions.ts, focusedEnvironments.ts, locations.ts | CREDITS.txt line present | unresolved |
| icicle-light-run.glb | polyfork-opt/…/icicle-light-run.glb | 84,624 → 18,096 | CottageModelPreview.tsx, environmentCompositions.ts, products.ts, stages.ts | CREDITS.txt line present | unresolved |
| kerb-storm-drain-inlet.glb | polyfork-opt/…/kerb-storm-drain-inlet.glb | 61,772 → 12,332 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| kids-bmx-bike.glb | polyfork-opt/…/kids-bmx-bike.glb | 243,896 → 40,888 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| kids-snow-fort.glb | polyfork-opt/…/kids-snow-fort.glb | 92,924 → 18,960 | stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| landscape-block-retaining-wall.glb | polyfork-opt/…/landscape-block-retaining-wall.glb | 54,128 → 10,528 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| letters-to-santa-mailbox.glb | polyfork-opt/…/letters-to-santa-mailbox.glb | 76,064 → 15,812 | focusedEnvironments.ts, locations.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| light-up-wireframe-reindeer.glb | polyfork-opt/…/light-up-wireframe-reindeer.glb | 106,272 → 20,704 | CottageModelPreview.tsx, DecorationLayer.tsx, environmentCompositions.ts, products.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| little-free-library-post.glb | polyfork-opt/…/little-free-library-post.glb | 45,484 → 12,624 | villageAdditions.ts | CREDITS.txt line present | unresolved |
| mrs-claus.glb | polyfork-opt/…/mrs-claus.glb | 1,923,892 → 232,988 | CocoaStage.tsx, index.tsx, products.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| municipal-snowplough-truck.glb | polyfork-opt/…/municipal-snowplough-truck.glb | 296,052 → 51,248 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| neighborhood-child.glb | polyfork-opt/…/neighborhood-child.glb | 589,676 → 107,924 | Villagers.tsx | CREDITS.txt line present | unresolved |
| netted-tree-bundle.glb | polyfork-opt/…/netted-tree-bundle.glb | 69,596 → 13,896 | environmentCompositions.ts, stages.ts | CREDITS.txt line present | unresolved |
| north-pole-lane-tile.glb | polyfork-opt/…/north-pole-lane-tile.glb | 73,836 → 14,480 | townPlan.ts | CREDITS.txt line present | unresolved |
| north-pole-sign-post.glb | polyfork-opt/…/north-pole-sign-post.glb | 93,436 → 16,668 | environmentCompositions.ts, itemLooks.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| north-pole-treat-table.glb | polyfork-opt/…/north-pole-treat-table.glb | 84,552 → 17,652 | environmentCompositions.ts, stages.ts | CREDITS.txt line present | unresolved |
| open-carport.glb | polyfork-opt/…/open-carport.glb | 62,008 → 11,996 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| ornament-shop.glb | polyfork-opt/…/ornament-shop.glb | 200,300 → 35,944 | ShopScene.tsx, destinations.ts, environmentCompositions.ts, environments.test.ts, environments.ts, focusedEnvironments.ts, localities.ts, locations.ts, products.ts, shops.test.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| ornamental-front-yard-tree.glb | polyfork-opt/…/ornamental-front-yard-tree.glb | 67,360 → 18,100 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| pair-of-ice-skates.glb | polyfork-opt/…/pair-of-ice-skates.glb | 86,792 → 20,896 | environmentCompositions.ts, locations.test.ts, locations.ts, stages.ts | CREDITS.txt line present | unresolved |
| parent-with-cut-tree.glb | polyfork-opt/…/parent-with-cut-tree.glb | 1,926,880 → 255,964 | products.ts, stages.ts | CREDITS.txt line present | unresolved |
| park-drinking-fountain.glb | polyfork-opt/…/park-drinking-fountain.glb | 87,088 → 17,796 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| park-picnic-shelter.glb | polyfork-opt/…/park-picnic-shelter.glb | 71,840 → 14,408 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| picket-fence-run.glb | polyfork-opt/…/picket-fence-run.glb | 59,900 → 12,928 | environmentCompositions.ts, itemLooks.ts | CREDITS.txt line present | unresolved |
| playground-roundabout.glb | polyfork-opt/…/playground-roundabout.glb | 71,400 → 15,456 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| playground-slide.glb | polyfork-opt/…/playground-slide.glb | 68,888 → 13,320 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| ploughed-snowbank-run.glb | polyfork-opt/…/ploughed-snowbank-run.glb | 80,900 → 16,892 | townPlan.ts | CREDITS.txt line present | unresolved |
| porch-front-cottage.glb | polyfork-opt/…/porch-front-cottage.glb | 179,848 → 32,296 | focusedEnvironments.ts, villageAdditions.ts | CREDITS.txt line present | unresolved |
| porch-rail-garland-run.glb | polyfork-opt/…/porch-rail-garland-run.glb | 136,392 → 31,592 | stages.ts | CREDITS.txt line present | unresolved |
| puffy-coat-kid.glb | polyfork-opt/…/puffy-coat-kid.glb | 1,948,776 → 254,484 | Villagers.tsx, cast.ts, index.tsx, roomCompositions.ts, townPlan.ts, townScene.ts | CREDITS.txt line present | unresolved |
| push-lawn-mower.glb | polyfork-opt/…/push-lawn-mower.glb | 84,128 → 21,524 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| raked-leaf-pile.glb | polyfork-opt/…/raked-leaf-pile.glb | 77,392 → 22,284 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| reindeer-stable.glb | polyfork-opt/…/reindeer-stable.glb | 287,344 → 54,792 | Village3DScreen.tsx, destinations.ts, environmentCompositions.ts, environments.ts, focusedEnvironments.ts, index.tsx, localities.ts, locations.ts, script.ts, stages.ts | CREDITS.txt line present | unresolved |
| reindeer.glb | polyfork-opt/…/reindeer.glb | 1,549,116 → 184,592 | CottageModelPreview.tsx, DecorationLayer.tsx, StableScene.tsx, Village3DScreen.tsx, environmentCompositions.ts, index.tsx, layout.ts, roomCompositions.ts, stages.ts, townPlan.ts, townScene.ts | CREDITS.txt line present | unresolved |
| residential-street-tile.glb | polyfork-opt/…/residential-street-tile.glb | 20,552 → 5,164 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| riding-lawn-tractor.glb | polyfork-opt/…/riding-lawn-tractor.glb | 226,816 → 43,580 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| rink-board-run.glb | polyfork-opt/…/rink-board-run.glb | 61,252 → 11,324 | environmentCompositions.ts, locations.test.ts, locations.ts, stages.ts | CREDITS.txt line present | unresolved |
| roll-out-wheelie-bin.glb | polyfork-opt/…/roll-out-wheelie-bin.glb | 68,184 → 17,208 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| rolled-kerb-run.glb | polyfork-opt/…/rolled-kerb-run.glb | 18,508 → 4,812 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| roof-snow-blanket-run.glb | polyfork-opt/…/roof-snow-blanket-run.glb | 96,860 → 19,512 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| roofline-string-light-run.glb | polyfork-opt/…/roofline-string-light-run.glb | 84,736 → 14,788 | CottageModelPreview.tsx, environmentCompositions.ts, products.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| sack-of-toys.glb | polyfork-opt/…/sack-of-toys.glb | 101,796 → 23,756 | focusedEnvironments.ts, locations.ts, products.ts, roomCompositions.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| sandbox.glb | polyfork-opt/…/sandbox.glb | 69,792 → 14,836 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| santa.glb | polyfork-opt/…/santa.glb | 1,891,780 → 256,660 | townPlan.ts | CREDITS.txt line present | unresolved |
| santas-sleigh.glb | polyfork-opt/…/santas-sleigh.glb | 327,896 → 55,888 | StableScene.tsx, index.tsx, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| santas-workshop.glb | polyfork-opt/…/santas-workshop.glb | 407,572 → 72,960 | destinations.ts, environmentCompositions.ts, localities.ts, locations.ts, script.ts, stages.ts | CREDITS.txt line present | unresolved |
| scene.glb | polyfork-opt/…/scene.glb | 38,717,044 → 4,733,208 | Village3DScreen.tsx, compressedModels.test.ts, locations.test.ts, testTown.ts, townPlan.ts, villageAdditions.ts | **NO CREDIT LINE** | unresolved |
| sidewalk-slab-tile.glb | polyfork-opt/…/sidewalk-slab-tile.glb | 44,032 → 8,240 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| single-storey-ranch-house.glb | polyfork-opt/…/single-storey-ranch-house.glb | 134,476 → 22,168 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| skateboard.glb | polyfork-opt/…/skateboard.glb | 187,064 → 35,328 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| snow-shovel.glb | polyfork-opt/…/snow-shovel.glb | 63,616 → 11,812 | townPlan.ts | CREDITS.txt line present | unresolved |
| snowball-pile.glb | polyfork-opt/…/snowball-pile.glb | 74,104 → 17,888 | environmentCompositions.ts, roomCompositions.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| snowman.glb | polyfork-opt/…/snowman.glb | 87,820 → 20,664 | CottageModelPreview.tsx, DecorationLayer.tsx, FrostyActor.tsx, environmentCompositions.ts, layout.test.ts, layout.ts, locations.ts, products.ts, roomCompositions.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| snowy-owl.glb | polyfork-opt/…/snowy-owl.glb | 1,606,768 → 183,368 | roomCompositions.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| split-level-house.glb | polyfork-opt/…/split-level-house.glb | 202,304 → 32,952 | focusedEnvironments.ts, villageAdditions.ts | CREDITS.txt line present | unresolved |
| spring-rider.glb | polyfork-opt/…/spring-rider.glb | 101,708 → 21,040 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| street-sign-post.glb | polyfork-opt/…/street-sign-post.glb | 29,560 → 8,476 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| suburban-pickup-truck.glb | polyfork-opt/…/suburban-pickup-truck.glb | 268,764 → 37,040 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| suburban-resident.glb | polyfork-opt/…/suburban-resident.glb | 685,444 → 119,432 | Villagers.tsx | CREDITS.txt line present | unresolved |
| teeter-totter.glb | polyfork-opt/…/teeter-totter.glb | 63,980 → 14,452 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| terrain.glb | polyfork-opt/…/terrain.glb | 3,041,328 → 392,996 | Village3DScreen.tsx, environmentCompositions.ts, locations.test.ts, roomCompositions.ts | CREDITS.txt line present | unresolved |
| timber-utility-pole.glb | polyfork-opt/…/timber-utility-pole.glb | 68,700 → 12,376 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| townhouse-row-unit.glb | polyfork-opt/…/townhouse-row-unit.glb | 96,216 → 17,340 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| toy-shelf.glb | polyfork-opt/…/toy-shelf.glb | 182,848 → 60,452 | environmentCompositions.ts, locations.ts, roomCompositions.ts | CREDITS.txt line present | unresolved |
| tree-lot-stand.glb | polyfork-opt/…/tree-lot-stand.glb | 106,096 → 23,976 | focusedEnvironments.ts, locations.ts, stages.ts | CREDITS.txt line present | unresolved |
| tree-netting-baler.glb | polyfork-opt/…/tree-netting-baler.glb | 90,280 → 19,420 | environmentCompositions.ts, stages.ts | CREDITS.txt line present | unresolved |
| trimmed-foundation-shrub.glb | polyfork-opt/…/trimmed-foundation-shrub.glb | 67,320 → 18,568 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| two-seat-toboggan.glb | polyfork-opt/…/two-seat-toboggan.glb | 336,496 → 56,132 | stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| two-storey-family-house.glb | polyfork-opt/…/two-storey-family-house.glb | 119,284 → 20,300 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| village-christmas-tree.glb | polyfork-opt/…/village-christmas-tree.glb | 224,088 → 51,280 | CottageModelPreview.tsx, Village3DScreen.tsx, environmentCompositions.ts, focusedEnvironments.ts, locations.test.ts, locations.ts, products.ts, roomCompositions.ts, stages.test.ts, stages.ts, townPlan.ts, townScene.ts | CREDITS.txt line present | unresolved |
| window-candle.glb | polyfork-opt/…/window-candle.glb | 68,688 → 13,904 | CottageModelPreview.tsx, products.ts, roomCompositions.ts, stages.ts | CREDITS.txt line present | unresolved |
| wooden-runner-sled.glb | polyfork-opt/…/wooden-runner-sled.glb | 235,812 → 43,920 | products.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| wrapped-present-pile.glb | polyfork-opt/…/wrapped-present-pile.glb | 91,228 → 18,896 | CottageModelPreview.tsx, environmentCompositions.ts, products.ts, roomCompositions.ts, stages.ts, townPlan.ts | CREDITS.txt line present | unresolved |
| yard-fence-gate-bay.glb | polyfork-opt/…/yard-fence-gate-bay.glb | 66,456 → 14,372 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| yard-sign.glb | polyfork-opt/…/yard-sign.glb | 41,984 → 10,716 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
| yellow-school-bus.glb | polyfork-opt/…/yellow-school-bus.glb | 270,604 → 43,152 | composed inside scene.glb / no direct source reference | CREDITS.txt line present | unresolved |
