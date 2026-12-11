import type { VillageMapManifest } from "@frostbound/contracts";
import { Badge } from "../../components/ui/index.js";
import { cx } from "../../components/ui/cx.js";

/**
 * Keyboard- and screen-reader-friendly alternative to the map: every
 * location as a plain button, in manifest order.
 */
export function LocationList(props: {
  manifest: VillageMapManifest;
  selectedId: string | null;
  onSelect: (locationId: string) => void;
}) {
  return (
    <nav className="village-list" aria-labelledby="village-list-title">
      <h2 id="village-list-title">Places in the village</h2>
      <ul>
        {props.manifest.locations.map((location) => {
          const selected = props.selectedId === location.id;
          return (
            <li key={location.id}>
              <button
                type="button"
                className={cx("village-list-item", selected && "is-selected")}
                data-location-id={location.id}
                aria-pressed={selected}
                onClick={() => props.onSelect(location.id)}
              >
                <span className="village-list-name">{location.label}</span>
                <span className="village-list-tagline">
                  {location.enabled ? location.tagline : "Opens later"}
                </span>
                {!location.enabled && <Badge>Coming soon</Badge>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
