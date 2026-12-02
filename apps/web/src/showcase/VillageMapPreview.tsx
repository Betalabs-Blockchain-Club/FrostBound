import { useState } from "react";
import { VILLAGE_MAP_MANIFEST } from "@frostbound/contracts";
import { Badge } from "../components/ui/index.js";
import {
  hotspotStyle,
  villageArtworkUrls,
  villageAspectRatio,
} from "../features/village/villageMap.js";
import "./showcase.css";
import "./village-map-preview.css";

/**
 * Dev preview of the fixed village map and its manifest (FB-05), at
 * /village-map. Draws every hotspot box and the UI safe areas over the
 * artwork so alignment can be checked. Not interactive: clickable
 * hotspots and location panels are FB-10.
 */
export function VillageMapPreview() {
  const manifest = VILLAGE_MAP_MANIFEST;
  const urls = villageArtworkUrls(manifest);
  const [useFallback, setUseFallback] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);

  return (
    <div className="showcase">
      <header>
        <p className="showcase-eyebrow">
          Preview · map {manifest.mapVersion} · {manifest.reference.width}×
          {manifest.reference.height} reference
        </p>
        <h1>Village map</h1>
        <p>
          Fixed authored artwork with percentage hotspots from{" "}
          <code>packages/contracts/src/village.ts</code>.
        </p>
        <div className="vm-controls">
          <label>
            <input
              type="checkbox"
              checked={showOverlay}
              onChange={(event) => setShowOverlay(event.target.checked)}
            />{" "}
            Show hotspots and safe areas
          </label>
          <label>
            <input
              type="checkbox"
              checked={useFallback}
              onChange={(event) => setUseFallback(event.target.checked)}
            />{" "}
            Show fallback placeholder
          </label>
        </div>
      </header>

      <div
        className="vm-stage"
        style={{ aspectRatio: villageAspectRatio(manifest) }}
      >
        <img
          className="vm-art"
          src={useFallback ? urls.fallback : urls.artwork}
          alt="The FROSTBOUND village at night"
          onError={() => setUseFallback(true)}
        />
        {showOverlay && (
          <div className="vm-overlay" aria-hidden="true">
            <div
              className="vm-safe"
              style={{ top: 0, height: `${manifest.safeAreas.top}%` }}
            />
            <div
              className="vm-safe"
              style={{ bottom: 0, height: `${manifest.safeAreas.bottom}%` }}
            />
            {manifest.locations.map((location) => (
              <div
                key={location.id}
                className={`vm-hotspot${location.enabled ? "" : " is-disabled"}`}
                style={hotspotStyle(location)}
              >
                <span>{location.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <table className="vm-table">
        <caption>Locations in manifest {manifest.mapVersion}</caption>
        <thead>
          <tr>
            <th scope="col">ID</th>
            <th scope="col">Label</th>
            <th scope="col">Kind</th>
            <th scope="col">Hotspot (x, y, w, h %)</th>
            <th scope="col">Feature</th>
          </tr>
        </thead>
        <tbody>
          {manifest.locations.map((location) => (
            <tr key={location.id}>
              <td>
                <code>{location.id}</code>
              </td>
              <td>{location.label}</td>
              <td>
                {location.kind}
                {!location.enabled && (
                  <>
                    {" "}
                    <Badge>Disabled</Badge>
                  </>
                )}
                {location.walletFeature && (
                  <>
                    {" "}
                    <Badge tone="warning">Wallet inside</Badge>
                  </>
                )}
              </td>
              <td>
                {location.hotspot.x}, {location.hotspot.y},{" "}
                {location.hotspot.width}, {location.hotspot.height}
              </td>
              <td>{location.feature}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
