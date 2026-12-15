# Cottage layout, decoration anchors and assets (FB-06)

Every player gets the **same fixed, authored cottage**. Personalisation is
limited to putting an owned item into one of the **predefined anchors**
below. There is no free positioning, dragging, rotating, building, or
player-created geometry. Saved cottage state is a map of `anchorId → itemId`
and never contains coordinates.

| What                              | Where                                                            |
| --------------------------------- | ---------------------------------------------------------------- |
| Anchor manifest (source of truth) | `packages/contracts/src/cottage.ts` (`COTTAGE_MANIFEST`)         |
| Cottage scenes                    | `apps/web/src/assets/cottage/cottage-{exterior,interior}-v1.svg` |
| Decoration sprites                | `apps/web/src/assets/decorations/item_<id>.svg`                  |
| Web helpers                       | `apps/web/src/features/cottage/cottageAssets.ts`                 |
| Preview (dev)                     | `/preview/cottage`                                               |

The current artwork is a **placeholder** that already follows the final
coordinate system and conventions.

## Scenes and coordinates

- Two scenes: **exterior** (outside) and **interior** (inside), each a
  fixed image at the **1200 × 900** (4:3) reference size.
- Anchor boxes are percentages (`0–100`) of their scene's reference box,
  `{ x, y, width, height }` from the top-left. This is the same convention
  as village hotspots.
- Scenes scale with `object-fit: contain` inside a container with
  `aspect-ratio: 1200 / 900`. Anchors are absolutely positioned in the same
  container, so they stay aligned at every size.

## Anchors (cottage v1)

| ID                      | Scene    | Type        | Allowed categories                 | Pivot         |
| ----------------------- | -------- | ----------- | ---------------------------------- | ------------- |
| `cottage_roof_peak`     | exterior | roof        | ornament, lighting                 | bottom centre |
| `cottage_window_left`   | exterior | window      | ornament, lighting                 | centre        |
| `cottage_window_right`  | exterior | window      | ornament, lighting                 | centre        |
| `cottage_door_wreath`   | exterior | door        | cottage_trim, ornament             | centre        |
| `cottage_porch_lantern` | exterior | porch       | lighting                           | bottom centre |
| `cottage_front_yard`    | exterior | yard        | yard_decor, lighting               | bottom centre |
| `cottage_hearth_mantel` | interior | mantel      | cottage_trim, ornament, tree_decor | bottom centre |
| `cottage_indoor_tree`   | interior | indoor_tree | tree_decor, ornament, lighting     | bottom centre |

- **IDs are stable.** The market catalogue (`compatibleAnchorIds`) and
  saved cottages refer to them, so never rename or reuse one. The first six
  match the IDs FB-23 already uses.
- **One item per anchor** (`exclusiveAnchors: true`).
- **Placement rule:** an item can go in an anchor only if its catalogue
  `category` is in the anchor's `allowedCategories`
  (`canPlaceInAnchor(anchorId, category)`). The server must also check
  ownership and the cottage version (FB-13).
- Anchors are at least 6% × 8% of the scene so they stay tappable.

### Item categories

`ornament`, `lighting`, `cottage_trim`, `tree_decor` (the categories the
market already uses) and `yard_decor`, which is new and is for
front-yard pieces such as snowmen or sleds.

## Decoration asset convention

- **File name:** `item_<itemId>.svg`, matching the catalogue's `assetId`
  (for example `item_pine_wreath.svg`).
- **Canvas:** `viewBox="0 0 128 128"`, with a transparent background (no
  full-canvas backdrop).
- **Framing:** draw the object to fill the canvas with only a small margin.
  The sprite is scaled to fit the anchor box (`object-fit: contain`) and
  aligned by the anchor's pivot:
  - `bottom_center`: the object's base touches the bottom edge (stars,
    lanterns, tabletop trees, yard pieces).
  - `center`: the object is centred (wreaths, window decorations,
    ornaments).
- **Size budget:** at most **8 KB** per sprite. Optimise SVGs with `svgo`
  before committing. Raster sprites, if ever needed, are WebP at 256 × 256
  (2×).
- **Accessibility:** include a `<title>` naming the item.
- **Safety:** no scripts and no external references (tests enforce this).

## Checks

Tests cover:

- the manifest is valid: unique `cottage_*` IDs, known scenes and
  categories, boxes inside the scene, tappable size, no overlap within a
  scene;
- every market item's `compatibleAnchorIds` exist and accept its category;
- every catalogue `assetId` has a sprite file;
- every sprite follows the convention above.

Run `npm test`.

## Adding a decoration

1. Add the item to the market catalogue (or the free catalogue, once it
   exists) with `assetId: "item_<id>"`, a category, and the anchors it fits.
2. Draw `item_<id>.svg` following the convention above and put it in
   `apps/web/src/assets/decorations/`.
3. Check it on `/preview/cottage`, then run `npm test`.

## Adding or changing an anchor

Only change anchors together with the cottage artwork. Bump
`cottageVersion`, keep existing IDs, and plan a migration for saved
cottages whose anchors moved or were removed.
