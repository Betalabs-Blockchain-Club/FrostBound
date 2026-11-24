# FROSTBOUND — Village UI Direction & Reusable Component Plan

**Document type:** Frontend UI implementation guide  
**Reference:** User-provided Christmas village image (`image(20261124-143628).png`)  
**Product constraint:** The village is pre-designed and fixed. Players explore and interact with it; they do not build it from empty ground.

---

## 1. Visual direction

Use the supplied image as the primary visual reference for the village experience.

The intended look is a **cozy, isometric, pixel-art Christmas village at night**:

- Fixed isometric composition with a central shared courtyard.
- Pre-placed cottages around the perimeter.
- Brick/tiled walkways connecting the locations.
- Warm lamp posts, illuminated windows and decorated fences.
- Snow-covered trees, Christmas lights and seasonal props.
- A central gathering area with benches, campfires and a Christmas tree.
- Dark blue/purple winter environment contrasted with warm golden light.
- Small animated details such as snowfall, twinkling lights and fire animation.

The image is a visual direction reference, not a requirement to copy its exact layout or assets. FROSTBOUND should use its own approved map artwork and asset licences.

## 2. Non-negotiable world interaction rules

The village is a **fixed authored environment**, not a town-building sandbox.

### Players can

- Explore the authored village.
- Click/tap designated buildings and locations to open their interaction panels.
- Enter their assigned cottage.
- Personalize their cottage through predefined decoration slots.
- Interact with shared locations and designated contribution points.
- Visit activities and social spaces made available by the event.

### Players cannot

- Build cottages, shops or other buildings from scratch.
- Place buildings freely on the map.
- Create, remove or move roads.
- Reshape terrain or change the map layout.
- Move existing map structures.
- Freely place decorations anywhere in the world.
- Change the authored positions of trees, lamps, fences, paths or other environment props.

**Implementation rule:** The map is authored artwork. Interactivity is provided by invisible/transparent hotspots and predefined interaction points layered over that artwork. Do not implement a free-placement, tile-building, drag-to-build or terrain-editing system.

---

## 3. Recommended screen composition

### 3.1 Main village screen

The village should be the main visual focus. Avoid making it look like a conventional dashboard with a large sidebar covering the map.

**Desktop layout**

1. **Top HUD**
   - FROSTBOUND logo/name.
   - Player avatar and display name.
   - Event progress or resource summary.
   - Inventory shortcut.
   - Profile/settings menu.

2. **Village scene**
   - Large fixed/isometric map artwork.
   - Designated clickable hotspots.
   - Subtle hover/focus feedback for interactive locations.
   - Ambient snowfall and selected environmental animations.
   - Optional map legend or location labels.

3. **Contextual interaction panel**
   - Opens when a player selects a hotspot.
   - Shows the location name, illustration/icon, short description and available actions.
   - Can be a side panel, popover or modal depending on the selected location.
   - Must not permanently obscure the village.

4. **Bottom quick actions**
   - Map/locations.
   - Inventory.
   - Diary/wishes.
   - Quests/activities.
   - Leaderboard.

**Mobile layout**

- Keep the village artwork as the primary screen.
- Use a compact top HUD.
- Use a bottom navigation bar.
- Open location details in a bottom sheet.
- Allow map panning/zooming only if needed for usability; do not let gestures move world objects.
- Keep important hotspots large enough to tap.

### 3.2 Interaction model

A location interaction should follow this pattern:

`Player selects hotspot → location panel opens → player chooses an allowed action → action is processed → updated state is shown`

Examples:

- Cottage hotspot → cottage preview/details → enter own cottage.
- Market hotspot → market panel → browse catalogue.
- Common tree hotspot → tree panel → contribute an eligible decoration.
- Wishing well hotspot → wishes panel → submit a wish.
- Activity hotspot → activity panel → start the activity.

A hotspot must not imply that the underlying building can be moved, edited or replaced.

---

## 4. Reusable repository components and patterns

The following public repositories were identified as useful references. Reuse should be selective: inspect the source, check its licence and dependencies, then adapt individual components or patterns. Do not copy an entire application or import an incompatible project wholesale.

### A. Christmas Interactive Space

Repository: https://github.com/Gerry1204/christmas-interactive-space

**Useful ideas/components to inspect**

- Layered SVG Christmas tree rendering.
- Tree light and ornament visual effects.
- Twinkling lights and ambient scene effects.
- Pixel-art companion/character presentation.
- Floating translucent control panels.
- Responsive desktop side panels and mobile control drawer.
- Small festive interaction feedback.

**FROSTBOUND use**

- Adapt the tree-decoration interaction pattern for the shared Christmas tree.
- Adapt floating panels for location details and player controls.
- Reuse suitable animation and presentation patterns for characters and festive objects.
- Keep the actual village map fixed; do not adopt unrestricted scene placement.

**Important:** The repository is a complete React/Vite application, not necessarily a packaged component library. Inspect `src/` and extract only suitable components after checking their dependencies and licence.

### B. Snowify

Repository: https://github.com/tarunawahyudi/snowify

**Useful components**

- `Snowify`
- `SnowCanvas`
- `Decorations`

**FROSTBOUND use**

- Add controlled snowfall as a non-interactive visual overlay.
- Use low or medium intensity by default.
- Keep decorative overlays behind important controls and hotspot interaction layers.
- Respect reduced-motion preferences.
- Avoid excessive snow particles on low-end/mobile devices.

Example integration pattern (verify the current package API before implementation):

```tsx
import { Snowify } from "snowify";

export function VillageExperience() {
  return (
    <>
      <Snowify
        intensity="low"
        decorations={false}
        decorateButtons={false}
      />
      <VillageScreen />
    </>
  );
}
```

Snowfall is an enhancement, not the village itself. It must not block clicks, reduce text contrast or affect gameplay state.

### C. Christmas Town Builder

Repository: https://github.com/rishikaupadhyay29/christmas-town-game

**Useful ideas to inspect**

- Christmas scene composition.
- Festive object artwork.
- Click/hover interaction feedback.
- Snowfall and depth styling.

**FROSTBOUND restriction**

Do **not** reuse its free town-building or click-to-place gameplay model. FROSTBOUND has a fixed map and predefined interaction/decoration slots. The repository is a visual and interaction reference only unless an individual asset/component can be cleanly separated and legally reused.

### D. Christmas Town

Repository: https://github.com/resiu/Christmas-Town

**Useful ideas to inspect**

- Clickable house/door regions on a scene.
- Moving from a town scene into a focused interior scene.
- Interactive Christmas objects inside a room.
- Ambient scene effects and contextual audio interactions.

**FROSTBOUND use**

- Use the scene-hotspot pattern to make authored cottages clickable.
- Use the transition-to-interior concept for entering the player's own cottage.
- Use focused interior interactions for predefined decoration slots.

Repository: https://github.com/resiu/Christmas-Town

### E. React Snowfall

Repository: https://github.com/cahilfoley/react-snowfall

**Useful component to inspect**

- Canvas-based React snowfall component.

**FROSTBOUND use**

- Alternative snowfall implementation if Snowify does not fit the existing React setup.
- Choose one snowfall solution; do not run multiple snowfall systems simultaneously.

---

## 5. FROSTBOUND component architecture

Build reusable FROSTBOUND components around the fixed-map model. Names below are suggested application components, not claims that these exact exports exist in the reference repositories.

```text
src/
├── components/
│   ├── village/
│   │   ├── VillageScene.tsx
│   │   ├── VillageArtwork.tsx
│   │   ├── VillageHotspot.tsx
│   │   ├── VillageHotspotLayer.tsx
│   │   ├── LocationPanel.tsx
│   │   ├── LocationBottomSheet.tsx
│   │   └── MapControls.tsx
│   │
│   ├── cottage/
│   │   ├── CottageScene.tsx
│   │   ├── CottageArtwork.tsx
│   │   ├── DecorationSlot.tsx
│   │   ├── DecorationPicker.tsx
│   │   └── CottagePreview.tsx
│   │
│   ├── festive/
│   │   ├── SnowLayer.tsx
│   │   ├── TwinkleEffect.tsx
│   │   ├── AmbientAudioControl.tsx
│   │   └── FestiveLighting.tsx
│   │
│   ├── layout/
│   │   ├── VillageHUD.tsx
│   │   ├── PlayerMenu.tsx
│   │   ├── QuickActionBar.tsx
│   │   ├── MobileBottomNav.tsx
│   │   └── ResponsiveDrawer.tsx
│   │
│   └── shared/
│       ├── AppButton.tsx
│       ├── ResourcePill.tsx
│       ├── ItemCard.tsx
│       ├── Modal.tsx
│       ├── Tooltip.tsx
│       └── LoadingState.tsx
│
├── data/
│   ├── villageLocations.ts
│   ├── villageHotspots.ts
│   └── decorationSlots.ts
│
└── styles/
    ├── theme.css
    ├── village.css
    └── pixel-art.css
```

### Component responsibilities

| Component | Responsibility |
|---|---|
| `VillageScene` | Composes the fixed map, hotspot layer, HUD and contextual panel |
| `VillageArtwork` | Renders the approved map artwork without allowing edits |
| `VillageHotspotLayer` | Positions interactive regions over the artwork |
| `VillageHotspot` | Handles focus, hover, tap and selection for one location |
| `LocationPanel` | Shows contextual details and allowed actions |
| `CottageScene` | Displays the player's cottage interior/exterior |
| `DecorationSlot` | Renders one predefined decoration anchor |
| `DecorationPicker` | Lets a player select an eligible item for a slot |
| `SnowLayer` | Provides ambient snowfall without intercepting input |
| `VillageHUD` | Displays player identity, resources and global navigation |
| `QuickActionBar` | Provides shortcuts to major FROSTBOUND modules |

---

## 6. Fixed map and hotspot implementation

### 6.1 Map artwork

Use one approved map illustration (or a deliberately layered set of map images) as the base. Keep its aspect ratio and coordinate system stable.

Possible asset formats:

- A high-resolution PNG/WebP background for a simple fixed scene.
- Layered transparent PNG/WebP assets if selected environmental elements need independent animation.
- SVG for interface icons and simple vector overlays.
- Sprite sheets for pixel-art character or object animations.

Do not recreate the entire map out of CSS rectangles or generic cards. The map artwork is the primary visual asset.

### 6.2 Hotspot configuration

Store hotspot coordinates and metadata as data rather than hardcoding click handlers throughout the map.

Example configuration:

```ts
export const villageHotspots = [
  {
    id: "market",
    label: "Christmas Market",
    x: 72.4,
    y: 28.5,
    width: 8,
    height: 12,
    action: "open-market",
  },
  {
    id: "common-tree",
    label: "Community Christmas Tree",
    x: 51.2,
    y: 55.0,
    width: 7,
    height: 13,
    action: "open-common-tree",
  },
  {
    id: "wishing-well",
    label: "Wishing Well",
    x: 37.0,
    y: 62.0,
    width: 7,
    height: 10,
    action: "open-wishing-well",
  },
];
```

Coordinates above are illustrative placeholders only. Determine final positions from the approved FROSTBOUND map artwork.

Use percentage-based positioning relative to the map container so hotspots remain aligned when the scene scales. Keep hotspot hit areas accessible and keyboard-focusable. Add a visible focus indicator and an accessible name.

### 6.3 Layer order

Recommended rendering order:

1. Base map artwork.
2. Non-interactive environmental effects (snow, glow, twinkle).
3. Character/ambient animation layers, if any.
4. Transparent hotspot layer.
5. HUD and navigation.
6. Contextual panels, dialogs and menus.

The hotspot layer must receive pointer input. Decorative overlays should use `pointer-events: none` unless they are intentionally interactive.

---

## 7. Cottage personalization UI

Cottage personalization is allowed only through predefined slots.

Example:

- Door wreath slot.
- Window-light slot.
- Roof decoration slot.
- Front-yard decoration slot.
- Indoor tree slot.
- Mantelpiece slot.

The interface should:

1. Show the cottage artwork.
2. Visually mark the available decoration slots.
3. Let the player select a slot.
4. Open a picker showing owned and eligible decorations.
5. Preview the selected item in that slot.
6. Save the selection.
7. Render the saved decoration in the assigned position.

Do not add free drag-and-drop positioning, arbitrary x/y placement, map editing or building placement.

---

## 8. Visual design system

### Palette direction

Use the reference image as a guide; finalize exact tokens with the design system.

| Token | Direction | Usage |
|---|---|---|
| Night blue | Deep navy/blue | Main background and night sky |
| Snow lavender | Muted blue-purple | Ground and distant environment |
| Warm amber | Golden yellow | Lamps, windows, fire and highlights |
| Pine green | Deep evergreen | Trees, wreaths and festive accents |
| Brick red | Muted warm red | Walkways, roofs and selected accents |
| Frost white | Soft off-white | Main text, snow and high-contrast details |
| Panel charcoal | Deep translucent navy | HUD and floating panels |

### UI styling

- Prefer compact, translucent dark panels over large opaque dashboard cards.
- Use warm golden accents for selected actions and interactive locations.
- Use pixel-art illustrations for world objects; use readable modern typography for interface text.
- Use subtle borders, shadows and glow rather than heavy gradients.
- Keep text contrast high even over a dark illustrated scene.
- Use consistent hover, selected, disabled, loading and error states.
- Avoid excessive animation that competes with the village artwork.

---

## 9. Responsive behaviour

### Desktop

- Map occupies most of the viewport.
- HUD remains compact.
- Context panels open beside the selected location.
- Hotspots show hover labels and focus indicators.
- Optional map zoom controls sit away from primary navigation.

### Tablet

- Keep map central.
- Use compact HUD.
- Panels may overlay the map.
- Ensure hotspots remain large enough for touch.

### Mobile

- Use a map viewport with a clear fit-to-screen option.
- Use bottom navigation and bottom sheets.
- Keep controls away from the device safe areas.
- Do not shrink hotspot targets to tiny pixel-art object dimensions; use larger invisible hit areas.
- Reduce or disable decorative effects on constrained devices.

---

## 10. Accessibility and performance

- Respect `prefers-reduced-motion`.
- Provide a way to mute ambient audio; audio must not autoplay unexpectedly.
- Ensure every hotspot is keyboard accessible.
- Give hotspots accessible labels independent of their artwork.
- Maintain sufficient contrast for panels and labels.
- Avoid pointer-blocking animation overlays.
- Lazy-load nonessential screens and large asset bundles.
- Use appropriately sized WebP/AVIF images where supported.
- Preload the main village artwork.
- Avoid unnecessary React re-renders during ambient animation.
- Use a single snowfall system.
- Test on mobile devices and lower-powered laptops.

---

## 11. Suggested implementation order

1. **Asset and licence audit**
   - Inspect the reference repositories.
   - Check licences and attribution requirements.
   - Identify reusable code, dependencies and assets.
   - Do not assume a visual asset is reusable merely because it is visible in a public repository.

2. **Village scene prototype**
   - Add the approved fixed map artwork.
   - Fit it responsively inside the scene container.
   - Add placeholder hotspots using percentage coordinates.

3. **Location interactions**
   - Add hover/focus feedback.
   - Add location panels and mobile bottom sheets.
   - Connect hotspots to existing FROSTBOUND modules.

4. **Cottage personalization**
   - Render cottage artwork.
   - Add predefined decoration slots.
   - Add the item picker and saved-state rendering.

5. **Festive effects**
   - Add a single snowfall solution.
   - Add subtle twinkle/light/fire animations where assets support them.
   - Add reduced-motion and performance handling.

6. **HUD and navigation**
   - Add player HUD, resources and quick actions.
   - Implement desktop, tablet and mobile navigation.

7. **Polish and testing**
   - Test hotspot alignment at all supported aspect ratios.
   - Test keyboard and touch interaction.
   - Test slow networks and lower-powered devices.
   - Verify no UI affordance suggests free-form building or map editing.

---

## 12. Acceptance criteria

- [ ] The village appears as a pre-designed, fixed isometric Christmas environment.
- [ ] The map is not an empty grid or user-buildable terrain.
- [ ] Buildings, roads, trees, lamps, fences and environment props cannot be moved by players.
- [ ] Players can select only configured location hotspots.
- [ ] Location interactions open contextual panels or screens.
- [ ] Players can enter their own cottage.
- [ ] Cottage decoration is restricted to predefined slots.
- [ ] No free-placement or town-building interface exists.
- [ ] Snow and ambient effects do not block hotspot interaction.
- [ ] The layout works on desktop, tablet and mobile.
- [ ] Reduced-motion and audio controls are supported.
- [ ] All reused code/assets have been licence-checked.

---

## 13. Repository references

- [Christmas Interactive Space](https://github.com/Gerry1204/christmas-interactive-space) — layered tree, festive interactions, pixel-art atmosphere and floating control-panel patterns.
- [Snowify](https://github.com/tarunawahyudi/snowify) — optional snowfall and decorative React components.
- [Christmas Town Builder](https://github.com/rishikaupadhyay29/christmas-town-game) — scene and festive interaction inspiration only; do not adopt its free-building mechanic.
- [Christmas Town](https://github.com/resiu/Christmas-Town) — clickable scene regions and town-to-interior interaction pattern.
- [React Snowfall](https://github.com/cahilfoley/react-snowfall) — alternative canvas-based snowfall component.

**Repository inspection note:** This guide identifies components and patterns described by the public repository pages/readmes. Before importing code, inspect the current source files, exact exports, dependency versions and licence terms. The suggested FROSTBOUND component names are application-level abstractions to implement or adapt; they are not asserted to be existing exports from those repositories.
