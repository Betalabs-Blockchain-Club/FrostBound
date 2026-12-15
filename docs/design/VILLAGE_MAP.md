# Village map and location manifest (FB-05)

The FROSTBOUND village is **fixed, authored artwork**. Players explore it and
open locations through hotspots; they never build, move, remove or reshape
anything. There is no terrain editor, building placement, road editing or
free-form object positioning, and none should be added.

| What                       | Where                                                        |
| -------------------------- | ------------------------------------------------------------ |
| Manifest (source of truth) | `packages/contracts/src/village.ts` (`VILLAGE_MAP_MANIFEST`) |
| Artwork                    | `apps/web/src/assets/village/village-map-v1.svg`             |
| Fallback placeholder       | `apps/web/src/assets/village/village-map-fallback.svg`       |
| Web helpers                | `apps/web/src/features/village/villageMap.ts`                |
| Alignment preview (dev)    | `/village-map`                                               |

The current artwork is a **placeholder** drawn for development. It already
uses the final coordinate system, so the real artwork can replace it without
code changes (see _Replacing the artwork_).

## Coordinate system

- **Reference box:** `1600 × 1000` (16:10). Every coordinate is relative to
  this box.
- **Unit:** percentages from `0` to `100` of the reference width (`x`,
  `width`) and height (`y`, `height`), measured from the top-left corner.
  This is the same convention as `VillageLocation.hotspot` and
  `isValidHotspot` in shared contracts (see `docs/architecture/API_CONVENTIONS.md`).
- **Hotspots** are axis-aligned rectangles `{ x, y, width, height }`. Make
  them generous: they are invisible tap targets, not outlines of the
  pixel art.

To convert from artwork pixels: `x% = px / 1600 * 100`, `y% = py / 1000 * 100`.

## Scaling behaviour

- The map container keeps the artwork's aspect ratio
  (`aspect-ratio: 1600 / 1000`; use `villageAspectRatio()`).
- The artwork fills it with `object-fit: contain`. On screens with a
  different shape, the container is letterboxed, never cropped or stretched.
- Hotspots are absolutely positioned inside the same container using their
  percentages (`hotspotStyle()`), so they stay aligned at every size.
- On phones, the map may be shown larger than the screen and panned
  (FB-10). Panning moves the camera only; it never moves world objects.

## UI safe areas

The top `10%` (HUD) and bottom `10%` (navigation) of the reference box are
**safe areas**: no hotspot may enter them, so overlays never cover a
location. The validator enforces this.

## Minimum hotspot size

Every hotspot is at least **6% wide and 8% tall**. That is about
`96 × 80` px at reference size and still roughly a 44 px tap target at
phone widths when the map is shown at its intended zoom.

## Render layers (back to front)

1. `base_artwork`: the authored map image.
2. `ambient_effects`: snowfall, glow and twinkle. These are decorative only
   and use `pointer-events: none`.
3. `milestone_overlays`: authored visual states revealed by community
   milestones (FB-11, FB-20).
4. `hotspots`: transparent, keyboard-focusable interactive regions.
5. `hud`: player identity, resources and navigation.
6. `panels`: location panels, dialogs and menus.

## Locations (map v1)

| ID                 | Label                   | Kind      | Opens | Enabled                   |
| ------------------ | ----------------------- | --------- | ----- | ------------------------- |
| `pine_woods`       | Pine Woods              | activity  | FB-18 | yes                       |
| `common_tree`      | Common Christmas Tree   | community | FB-20 | yes                       |
| `hall_of_fame`     | Hall of Fame            | community | FB-20 | yes                       |
| `observatory`      | Transaction Observatory | commerce  | FB-26 | yes                       |
| `wishing_well`     | Wishing Well            | social    | FB-15 | yes                       |
| `village_square`   | Village Square          | shared    | FB-18 | yes                       |
| `christmas_market` | Christmas Market        | commerce  | FB-23 | yes (wallet asked inside) |
| `frozen_lake`      | Frozen Lake             | activity  | FB-18 | yes                       |
| `player_cottage`   | Your Cottage            | personal  | FB-13 | yes                       |
| `post_office`      | Post Office             | optional  | FB-28 | no                        |
| `kitchen`          | Christmas Kitchen       | optional  | FB-29 | no                        |

IDs are **stable**: activities (`locationId`), decorations and saved state
refer to them. Never rename or reuse an ID. Add a new one instead, and
disable old ones with `enabled: false`.

## Validation

`validateVillageManifest()` checks for snake_case and unique IDs, labels,
hotspots inside the artwork, hotspots outside the safe areas, the minimum
size, and no overlapping hotspots. Tests also check that every activity's
`locationId` exists in the manifest and that the artwork matches the
reference box. Run `npm test`.

## Asset rules

- **Format:** SVG for vector art. For raster art, use WebP (plus a PNG
  fallback only if required), exported at `1600 × 1000` and `3200 × 2000`
  (2×).
- **Budget:** the main artwork must stay under **100 KB** for SVG. For
  WebP, keep it under 300 KB at 2×. The fallback stays under 2 KB.
- **No scripts or external references** inside SVG files (tests enforce
  this).
- Run SVGs through an optimizer (for example `svgo`) before committing.
- **Fallback:** if the artwork fails to load, show `village-map-fallback.svg`
  in the same box. Hotspots keep working because they don't depend on the
  image.

## Replacing the artwork

1. Export the new art at the `1600 × 1000` reference (16:10).
2. If buildings moved, update the hotspot percentages in
   `VILLAGE_MAP_MANIFEST`, bump `mapVersion` (for example `v2`) and rename
   the asset to match (`village-map-v2.svg`, or `.webp`).
3. Update the imports in `features/village/villageMap.ts`.
4. Open `/village-map`, turn on the overlay, and check that every box sits
   on its building.
5. Run `npm test`.
