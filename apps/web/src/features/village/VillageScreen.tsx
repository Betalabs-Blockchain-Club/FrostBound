import { useEffect, useState } from "react";
import {
  VILLAGE_MAP_MANIFEST,
  type VillageMapLocation,
  type VillageState,
} from "@frostbound/contracts";
import { ErrorState } from "../../components/ui/index.js";
import type { PlayerSpacesApi } from "../playerSpaces/api.js";
import {
  hotspotStyle,
  villageArtworkUrls,
  villageAspectRatio,
} from "./villageMap.js";
import "./village-screen.css";

const LOCATION_ROUTES: Record<string, string> = {
  player_cottage: "/cottage",
  wishing_well: "/wishes",
  common_tree: "/tree",
  christmas_market: "/market",
  pine_woods: "/activities",
  frozen_lake: "/activities",
  village_square: "/activities",
  hall_of_fame: "/leaderboard",
  observatory: "/observatory",
};

const KNOWN_VISUAL_STATES = new Set([
  "tree_stage_0",
  "tree_stage_1",
  "tree_stage_2",
  "tree_stage_3",
  "tree_stage_4",
  "hall_banner_lit",
  "square_lanterns_lit",
]);

export function VillageScreen(props: {
  api: Pick<PlayerSpacesApi, "getVillageState">;
  onNavigate: (path: string) => void;
}) {
  const [selected, setSelected] = useState<VillageMapLocation | null>(null);
  const [state, setState] = useState<VillageState | null>(null);
  const [stateError, setStateError] = useState<string | null>(null);
  const [artwork, setArtwork] = useState(villageArtworkUrls().artwork);

  async function loadVillageState() {
    setStateError(null);
    try {
      setState(await props.api.getVillageState());
    } catch {
      setStateError("Shared village updates are temporarily unavailable.");
    }
  }

  useEffect(() => {
    void loadVillageState();
  }, [props.api]);

  const enabledLocations = VILLAGE_MAP_MANIFEST.locations.filter(
    (location) => location.enabled,
  );
  const locationState = new Map(
    state?.locations.map((location) => [
      location.locationId,
      location.visualStateIds.filter((id) => KNOWN_VISUAL_STATES.has(id)),
    ]),
  );
  const urls = villageArtworkUrls();

  function openLocation(location: VillageMapLocation) {
    if (location.enabled) setSelected(location);
  }

  return (
    <section
      className="fb-page fb-village-page"
      aria-labelledby="village-title"
    >
      <header className="fb-page-header">
        <div>
          <p className="fb-eyebrow">A fixed, authored winter world</p>
          <h1 id="village-title" className="fb-page-title">
            The Village
          </h1>
          <p className="fb-page-description">
            Choose a marked location to explore. Buildings, paths and terrain
            are part of the shared map and cannot be moved.
          </p>
          <div className="fb-actions">
            <button type="button" onClick={() => props.onNavigate("/explore")}>
              Explore the 3D village
            </button>
          </div>
        </div>
      </header>

      <div className="fb-village-layout">
        <div
          className="fb-village-map"
          role="region"
          style={{ aspectRatio: villageAspectRatio() }}
          aria-label="Fixed village map"
        >
          <img
            className="fb-village-map__art"
            src={artwork}
            alt="Snowy FROSTBOUND village at night"
            onError={() => setArtwork(urls.fallback)}
          />
          <div className="fb-village-hotspots">
            {enabledLocations.map((location) => {
              const visualIds = locationState.get(location.id) ?? [];
              return (
                <button
                  type="button"
                  key={location.id}
                  data-location-id={location.id}
                  className={`fb-village-hotspot${selected?.id === location.id ? " is-selected" : ""}`}
                  style={hotspotStyle(location)}
                  aria-label={`${location.label}: ${location.tagline}`}
                  aria-pressed={selected?.id === location.id}
                  onClick={() => openLocation(location)}
                >
                  <span className="fb-village-hotspot__label">
                    {location.label}
                  </span>
                  {visualIds.map((visualId) => (
                    <span
                      key={visualId}
                      className={`fb-village-state fb-village-state--${visualId}`}
                      aria-label={visualId.replaceAll("_", " ")}
                    />
                  ))}
                </button>
              );
            })}
          </div>
        </div>

        <aside className="fb-location-panel" aria-live="polite">
          {selected ? (
            <>
              <p className="fb-eyebrow">{selected.kind} location</p>
              <h2>{selected.label}</h2>
              <p>{selected.description}</p>
              <p className="fb-location-panel__tagline">{selected.tagline}</p>
              <div className="fb-actions">
                <button
                  type="button"
                  onClick={() =>
                    props.onNavigate(LOCATION_ROUTES[selected.id] ?? "/village")
                  }
                >
                  Explore location
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setSelected(null)}
                >
                  Close
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="fb-eyebrow">Where to?</p>
              <h2>Choose a location</h2>
              <p>Select any highlighted place on the fixed map.</p>
            </>
          )}
          {stateError && (
            <ErrorState
              message={stateError}
              onRetry={() => void loadVillageState()}
              retryLabel="Retry shared updates"
            />
          )}
        </aside>
      </div>

      <section className="fb-location-list" aria-labelledby="locations-heading">
        <div className="fb-section-heading">
          <div>
            <p className="fb-eyebrow">Keyboard and screen-reader alternative</p>
            <h2 id="locations-heading">Village locations</h2>
          </div>
        </div>
        <ul>
          {enabledLocations.map((location) => (
            <li key={location.id}>
              <button
                type="button"
                aria-pressed={selected?.id === location.id}
                onClick={() => openLocation(location)}
              >
                <span>{location.label}</span>
                <small>{location.tagline}</small>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
