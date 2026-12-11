import type { VillageMapManifest, VillageState } from "@frostbound/contracts";
import { overlaysFor } from "./villageState.js";

/**
 * The `milestone_overlays` and lighting layers: authored art that reflects
 * server-reported village state. Purely decorative: it sits under the
 * hotspots and never receives pointer input.
 */
export function VillageOverlays(props: {
  manifest: VillageMapManifest;
  state: VillageState | null;
}) {
  if (!props.state) return null;
  const overlays = overlaysFor(props.state, props.manifest);
  return (
    <div className="village-overlays" aria-hidden="true">
      <div className={`village-lighting village-${props.state.lighting}`} />
      {overlays.map((overlay) => (
        <img
          key={overlay.locationId}
          className="village-overlay"
          src={overlay.url}
          alt=""
          draggable={false}
          data-location-id={overlay.locationId}
          data-visual-state={overlay.visualStateId}
          style={overlay.style}
        />
      ))}
    </div>
  );
}
