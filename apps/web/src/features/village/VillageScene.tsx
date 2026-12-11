import { useEffect, useRef, useState, type Ref } from "react";
import type {
  VillageMapLocation,
  VillageMapManifest,
  VillageState,
} from "@frostbound/contracts";
import { cx } from "../../components/ui/cx.js";
import { VillageOverlays } from "./VillageOverlays.js";
import {
  hotspotStyle,
  villageArtworkUrls,
  villageAspectRatio,
} from "./villageMap.js";

export interface VillageSceneProps {
  manifest: VillageMapManifest;
  selectedId: string | null;
  onSelect: (locationId: string) => void;
  /** Lets the parent return focus to the hotspot that opened a panel. */
  hotspotRef?: (locationId: string) => Ref<HTMLButtonElement>;
  /** Server-reported state that drives milestone overlays (FB-11). */
  villageState?: VillageState | null;
}

export function hotspotLabel(location: VillageMapLocation): string {
  return location.enabled
    ? `${location.label}: ${location.tagline}`
    : `${location.label}: opens later in the event`;
}

/**
 * The fixed village artwork with one button per manifest location. The
 * buttons are the only interactive elements: nothing can be dragged,
 * moved or edited. Hotspots and artwork share one aspect-ratio box, so
 * percentage positions stay aligned at every size.
 */
export function VillageScene(props: VillageSceneProps) {
  const { manifest } = props;
  const urls = villageArtworkUrls(manifest);
  const [failed, setFailed] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);

  // On narrow screens the map pans sideways; start centred on the square.
  useEffect(() => {
    const el = viewport.current;
    if (el && el.scrollWidth > el.clientWidth)
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);

  return (
    <div className="village-viewport" ref={viewport}>
      <div
        className="village-stage"
        style={{ aspectRatio: villageAspectRatio(manifest) }}
      >
        <img
          className="village-art"
          src={failed ? urls.fallback : urls.artwork}
          alt=""
          draggable={false}
          onError={() => setFailed(true)}
        />
        {!failed && (
          <VillageOverlays
            manifest={manifest}
            state={props.villageState ?? null}
          />
        )}
        <div className="village-hotspots" role="group" aria-label="Village map">
          {manifest.locations.map((location) => {
            const selected = props.selectedId === location.id;
            return (
              <button
                key={location.id}
                ref={props.hotspotRef?.(location.id)}
                type="button"
                className={cx(
                  "village-hotspot",
                  selected && "is-selected",
                  !location.enabled && "is-disabled",
                )}
                style={hotspotStyle(location)}
                data-location-id={location.id}
                aria-label={hotspotLabel(location)}
                aria-pressed={selected}
                onClick={() => props.onSelect(location.id)}
              >
                <span className="village-hotspot-label" aria-hidden="true">
                  {location.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
