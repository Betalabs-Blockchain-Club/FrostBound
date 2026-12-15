# Phase 6 Polyfork focused-environment audit

## Kit inventory

The downloaded `kit-christmas-village-fbc27a` directory contains 122 GLBs:
the canonical `scene.glb` plus all 121 parts named in `kit.json`. Each of the
121 kit part entries has a corresponding `.glb` file. The mapping below uses
only those local model files; environment assembly for the rink reuses its
authored tile, board, and skate GLBs. The canonical scene and its layout are
unchanged.

## Clickable world targets

| Clickable target                | Focused Polyfork GLB                                                | Feature route / state                                     |
| ------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------- |
| Common Christmas Tree           | `village-christmas-tree.glb`                                        | `/tree` community progress and contributions              |
| Candy Shop                      | `candy-shop.glb`                                                    | `/market` read-only catalogue                             |
| Ornament Shop                   | `ornament-shop.glb`                                                 | `/market` read-only catalogue                             |
| Lights Shop                     | `christmas-lights-shop.glb`                                         | `/market` read-only catalogue                             |
| Market Stall                    | `christmas-market-stall.glb`                                        | `/market` read-only catalogue                             |
| Tree Lot                        | `tree-lot-stand.glb`                                                | `/market` read-only catalogue                             |
| Ice Rink                        | `ice-rink-tile.glb`, `rink-board-run.glb`, `pair-of-ice-skates.glb` | `/activities` existing activities and quests              |
| Reindeer Stable                 | `reindeer-stable.glb`                                               | `/activities` existing activities and quests              |
| Santa's Mailbox / Post Office   | `letters-to-santa-mailbox.glb`                                      | `/post-office` only when enabled                          |
| Hot Cocoa Stand                 | `hot-cocoa-stand.glb`                                               | `/kitchen` only when enabled                              |
| Your Cottage contextual control | `porch-front-cottage.glb`                                           | `/cottage` assigned cottage data, fixed slots and privacy |

## Known missing scene assets

The kit has no dedicated Wishing Well, observatory, leaderboard/trophy board,
quest board, diary/book, or standalone post-office building GLB. Those features
remain reachable through their existing feature route UI; this implementation
does not fabricate matching environments. The physical post-office target is
the kit's actual letters-to-Santa mailbox. The shared market route uses the
actual shop/stall model selected by each physical target.

## Navigation behavior

Selecting a physical hotspot switches the existing Canvas to that kit model and
temporarily hides the original village scene while keeping it mounted. The
focused model is centered and uniformly framed; its camera eases into position
and retains OrbitControls rotation and zoom. Back to Village restores the
original scene and its camera pose without recreating the Canvas. Direct
feature URLs focus an existing mapped model where one exists.

## Phase 8 update

Phase 8 supersedes the "content below the viewport" layout. The viewport fills
the screen and nothing renders below it. Rooms without a village object
(inventory, diary, wishing well, leaderboard, observatory, community, profile,
account and wallet) have their own environment type (`RoomEnvironmentId`),
built from the approved third-party assets in `public/assets/external/`.
`environmentForFeaturePath` in `apps/web/src/features/village3d/environments.ts`
is the single route-to-environment mapping. Every feature opens through an
in-world hotspot that shows a themed surface inside the viewport.
