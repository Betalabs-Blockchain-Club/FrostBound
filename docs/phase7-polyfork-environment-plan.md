# Phase 7 Polyfork asset inventory and focused-scene plan

## Inventory

The downloaded kit contains 122 GLBs: `scene.glb` plus 121 individual assets listed below. The original `scene.glb` remains the canonical village. Focus scenes use individual kit GLBs only. The focused compositions reuse cached GLTFs through Drei `useGLTF`; they do not clone a second full village.

### Individual assets by kit class

**Terrain (1)**

`terrain.glb`

**Building (19)**

`backyard-deck-module.glb`, `backyard-garden-shed.glb`, `candy-shop.glb`, `christmas-lights-shop.glb`, `christmas-market-stall.glb`, `detached-garage.glb`, `elf-workyard-shelter.glb`, `front-porch-bay-module.glb`, `hot-cocoa-stand.glb`, `open-carport.glb`, `ornament-shop.glb`, `park-picnic-shelter.glb`, `porch-front-cottage.glb`, `reindeer-stable.glb`, `santas-workshop.glb`, `single-storey-ranch-house.glb`, `split-level-house.glb`, `townhouse-row-unit.glb`, `two-storey-family-house.glb`

**Prop (79)**

`a-frame-cut-tree-rack.glb`, `above-ground-pool.glb`, `backyard-barbecue-grill.glb`, `backyard-doghouse.glb`, `backyard-swing-set.glb`, `backyard-trampoline.glb`, `big-wrapped-present.glb`, `board-privacy-fence-run.glb`, `broad-canopy-shade-tree.glb`, `candy-cane-arch.glb`, `candy-cane-path-markers.glb`, `chain-link-fence-run.glb`, `christmas-yard-inflatable.glb`, `clipped-boundary-hedge-run.glb`, `cobra-head-street-light.glb`, `columnar-evergreen-shrub.glb`, `curbside-mailbox.glb`, `cut-fir-in-a-bucket.glb`, `driveway-basketball-hoop.glb`, `driveway-slab-tile.glb`, `elf-toy-workbench.glb`, `elf-wrapping-table.glb`, `evergreen-door-wreath.glb`, `folding-lawn-chair.glb`, `front-walk-path-run.glb`, `front-yard-fir-tree.glb`, `garden-birdbath.glb`, `garland-lamp-post.glb`, `giant-lawn-ornament-ball.glb`, `gingerbread-house.glb`, `hung-stocking-set.glb`, `hvac-condenser-unit.glb`, `ice-rink-tile.glb`, `icicle-light-run.glb`, `kerb-storm-drain-inlet.glb`, `kids-snow-fort.glb`, `landscape-block-retaining-wall.glb`, `letters-to-santa-mailbox.glb`, `light-up-wireframe-reindeer.glb`, `little-free-library-post.glb`, `netted-tree-bundle.glb`, `north-pole-lane-tile.glb`, `north-pole-sign-post.glb`, `north-pole-treat-table.glb`, `ornamental-front-yard-tree.glb`, `pair-of-ice-skates.glb`, `park-drinking-fountain.glb`, `picket-fence-run.glb`, `playground-roundabout.glb`, `playground-slide.glb`, `ploughed-snowbank-run.glb`, `porch-rail-garland-run.glb`, `push-lawn-mower.glb`, `raked-leaf-pile.glb`, `residential-street-tile.glb`, `rink-board-run.glb`, `roll-out-wheelie-bin.glb`, `rolled-kerb-run.glb`, `roof-snow-blanket-run.glb`, `roofline-string-light-run.glb`, `sack-of-toys.glb`, `sandbox.glb`, `sidewalk-slab-tile.glb`, `snow-shovel.glb`, `snowball-pile.glb`, `snowman.glb`, `spring-rider.glb`, `street-sign-post.glb`, `teeter-totter.glb`, `timber-utility-pole.glb`, `toy-shelf.glb`, `tree-lot-stand.glb`, `tree-netting-baler.glb`, `trimmed-foundation-shrub.glb`, `village-christmas-tree.glb`, `window-candle.glb`, `wrapped-present-pile.glb`, `yard-fence-gate-bay.glb`, `yard-sign.glb`

**Animal (9)**

`caroler.glb`, `elf-present-carrier.glb`, `elf-toymaker.glb`, `mrs-claus.glb`, `parent-with-cut-tree.glb`, `puffy-coat-kid.glb`, `reindeer.glb`, `santa.glb`, `snowy-owl.glb`

**Character (2)**

`neighborhood-child.glb`, `suburban-resident.glb`

**Vehicle (11)**

`family-crossover-suv.glb`, `family-minivan.glb`, `kids-bmx-bike.glb`, `municipal-snowplough-truck.glb`, `riding-lawn-tractor.glb`, `santas-sleigh.glb`, `skateboard.glb`, `suburban-pickup-truck.glb`, `two-seat-toboggan.glb`, `wooden-runner-sled.glb`, `yellow-school-bus.glb`

## Focused environment composition plan

Each location uses kit-scale metre placements. `terrain.glb` supplies snowy ground. Existing path runs, picket fences, decorated firs, garland lamps, gifts, market stalls, and characters create the surroundings. Focused GLBs use Drei's shared cache. The selected attraction remains centered with orbit and zoom controls. Authored shop lights contrast with the cool snow; focused scenes cast shadows.

| Focused location                  | Main attraction and exact surrounding assets                                                                                                                                                                                                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Personal cottage (`your-cottage`) | `porch-front-cottage.glb`; `terrain.glb`, `picket-fence-run.glb`, `front-yard-fir-tree.glb`, `village-christmas-tree.glb`, `garland-lamp-post.glb`, `front-walk-path-run.glb`, `candy-cane-path-markers.glb`, `porch-rail-garland-run.glb`, `evergreen-door-wreath.glb`, `snowman.glb`, `big-wrapped-present.glb`. |
| Candy Shop                        | `candy-shop.glb`; `terrain.glb`, `picket-fence-run.glb`, `front-yard-fir-tree.glb`, `village-christmas-tree.glb`, `garland-lamp-post.glb`, `front-walk-path-run.glb`, `candy-cane-path-markers.glb`, `big-wrapped-present.glb`.                                                                                    |
| Ornament Shop                     | `ornament-shop.glb`; `terrain.glb`, `picket-fence-run.glb`, `front-yard-fir-tree.glb`, `village-christmas-tree.glb`, `garland-lamp-post.glb`, `front-walk-path-run.glb`, `giant-lawn-ornament-ball.glb`, `big-wrapped-present.glb`.                                                                                |
| Lights Shop                       | `christmas-lights-shop.glb`; `terrain.glb`, `picket-fence-run.glb`, `front-yard-fir-tree.glb`, `village-christmas-tree.glb`, `garland-lamp-post.glb`, `front-walk-path-run.glb`, `icicle-light-run.glb`, `light-up-wireframe-reindeer.glb`.                                                                        |
| Market Stall                      | Three `christmas-market-stall.glb` instances (center stall plus two flanking stalls); `terrain.glb`, `picket-fence-run.glb`, `front-yard-fir-tree.glb`, `village-christmas-tree.glb`, `garland-lamp-post.glb`, `front-walk-path-run.glb`, `big-wrapped-present.glb`, `caroler.glb`.                                |
| Tree Lot                          | `tree-lot-stand.glb`; `terrain.glb`, `picket-fence-run.glb`, `front-yard-fir-tree.glb`, `village-christmas-tree.glb`, `garland-lamp-post.glb`, `front-walk-path-run.glb`, `cut-fir-in-a-bucket.glb`, `netted-tree-bundle.glb`, `a-frame-cut-tree-rack.glb`.                                                        |
| Ice Rink                          | `ice-rink-tile.glb` plus two more rink tiles, four `rink-board-run.glb` placements, and `pair-of-ice-skates.glb`; `terrain.glb`, `picket-fence-run.glb`, `front-yard-fir-tree.glb`, `garland-lamp-post.glb`, `candy-cane-path-markers.glb`, `snowman.glb`.                                                         |
| Reindeer Stable                   | `reindeer-stable.glb`; `terrain.glb`, `picket-fence-run.glb`, `front-yard-fir-tree.glb`, `village-christmas-tree.glb`, `garland-lamp-post.glb`, `front-walk-path-run.glb`, two `reindeer.glb` placements, `snowball-pile.glb`.                                                                                     |
| Mailbox / Post Office interaction | `letters-to-santa-mailbox.glb`; `terrain.glb`, `front-walk-path-run.glb`, `candy-cane-arch.glb`, `front-yard-fir-tree.glb`, `garland-lamp-post.glb`, `picket-fence-run.glb`, `snowman.glb`.                                                                                                                        |
| Hot Cocoa Stand                   | `hot-cocoa-stand.glb`; `terrain.glb`, `picket-fence-run.glb`, `front-yard-fir-tree.glb`, `village-christmas-tree.glb`, `garland-lamp-post.glb`, `front-walk-path-run.glb`, `snowman.glb`, `north-pole-treat-table.glb`, `big-wrapped-present.glb`.                                                                 |
| Village Christmas Tree            | `village-christmas-tree.glb`; `terrain.glb`, `front-walk-path-run.glb`, `picket-fence-run.glb`, `front-yard-fir-tree.glb`, `garland-lamp-post.glb`, `wrapped-present-pile.glb`, `snowman.glb`, `big-wrapped-present.glb`.                                                                                          |

The exact positions and repetitions are in [`environmentCompositions.ts`](../apps/web/src/features/village3d/environmentCompositions.ts). Unit tests verify every configured filename is a local GLB.

### Browser captures

| Focused environment    | Browser capture                                                      |
| ---------------------- | -------------------------------------------------------------------- |
| Personal cottage       | [phase7-cottage.png](screenshots/phase7-cottage.png)                 |
| Candy Shop             | [phase7-candy-shop.png](screenshots/phase7-candy-shop.png)           |
| Ornament Shop          | [phase7-ornament-shop.png](screenshots/phase7-ornament-shop.png)     |
| Lights Shop            | [phase7-lights-shop.png](screenshots/phase7-lights-shop.png)         |
| Market Stall           | [phase7-market.png](screenshots/phase7-market.png)                   |
| Tree Lot               | [phase7-tree-lot.png](screenshots/phase7-tree-lot.png)               |
| Ice Rink               | [phase7-ice-rink.png](screenshots/phase7-ice-rink.png)               |
| Reindeer Stable        | [phase7-reindeer-stable.png](screenshots/phase7-reindeer-stable.png) |
| Mailbox / Post Office  | [phase7-post-office.png](screenshots/phase7-post-office.png)         |
| Hot Cocoa Stand        | [phase7-hot-cocoa-stand.png](screenshots/phase7-hot-cocoa-stand.png) |
| Village Christmas Tree | [phase7-common-tree.png](screenshots/phase7-common-tree.png)         |

## Asset limitations

- The kit has no indoor room shell or dedicated interior furniture set. Cottage stays an exterior porch environment; no interior is fabricated.
- No bench model is present. Folding chairs exist, but are not represented as benches.
- The kit has no dedicated Post Office building, wishing well, observatory, leaderboard, quest board, trophy display, or diary/book. The mailbox is the existing postal asset.
- The kit has no skybox or environment panorama; the clear winter sky remains the scene background, while the kit terrain and props compose the ground environment. The terrain GLB has a finite island edge that can remain visible at the viewport edges.
- Terrain and each environmental part are reused kit GLBs. There are no procedural primitive meshes in the composition.
