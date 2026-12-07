import { useState } from "react";
import { COTTAGE_MANIFEST, type CottageSceneId } from "@frostbound/contracts";
import { Badge } from "../components/ui/index.js";
import {
  anchorStyle,
  cottageAspectRatio,
  cottageSceneUrl,
  decorationUrl,
  spriteObjectPosition,
} from "../features/cottage/cottageAssets.js";
import "./showcase.css";
import "./village-map-preview.css";
import "./cottage-preview.css";

/**
 * Sample placements for the preview only. Real placements come from the
 * player's saved cottage configuration (FB-13).
 */
const SAMPLE_PLACEMENTS: Record<string, string> = {
  cottage_roof_peak: "item_golden_star",
  cottage_window_left: "item_cottage_window_glow",
  cottage_window_right: "item_snowflake_ornament",
  cottage_door_wreath: "item_pine_wreath",
  cottage_porch_lantern: "item_warm_lantern",
  cottage_hearth_mantel: "item_grand_tree_decoration",
};

/**
 * Dev preview of the cottage scenes, anchors and decoration sprites
 * (FB-06), at /cottage. Shows anchor boxes and sample items placed in
 * them. Choosing and saving decorations is FB-13.
 */
export function CottagePreview() {
  const manifest = COTTAGE_MANIFEST;
  const [showAnchors, setShowAnchors] = useState(true);
  const [showItems, setShowItems] = useState(true);

  return (
    <div className="showcase">
      <header>
        <p className="showcase-eyebrow">
          Preview · cottage {manifest.cottageVersion} ·{" "}
          {manifest.reference.width}×{manifest.reference.height} reference
        </p>
        <h1>Cottage &amp; decoration anchors</h1>
        <p>
          Fixed cottage artwork with predefined anchors from{" "}
          <code>packages/contracts/src/cottage.ts</code>. Items can only go in
          these slots.
        </p>
        <div className="vm-controls">
          <label>
            <input
              type="checkbox"
              checked={showAnchors}
              onChange={(event) => setShowAnchors(event.target.checked)}
            />{" "}
            Show anchor boxes
          </label>
          <label>
            <input
              type="checkbox"
              checked={showItems}
              onChange={(event) => setShowItems(event.target.checked)}
            />{" "}
            Show sample decorations
          </label>
        </div>
      </header>

      <div className="cp-scenes">
        {manifest.scenes.map((scene) => (
          <figure key={scene.id} className="cp-scene">
            <figcaption>{scene.label}</figcaption>
            <div
              className="vm-stage cp-stage"
              style={{ aspectRatio: cottageAspectRatio(manifest) }}
            >
              <img
                className="vm-art"
                src={cottageSceneUrl(scene.id as CottageSceneId, manifest)}
                alt={`Cottage ${scene.label.toLowerCase()}`}
              />
              {manifest.anchors
                .filter((anchor) => anchor.scene === scene.id)
                .map((anchor) => {
                  const assetId = SAMPLE_PLACEMENTS[anchor.id];
                  const url = assetId ? decorationUrl(assetId) : undefined;
                  return (
                    <div
                      key={anchor.id}
                      className={`cp-anchor${showAnchors ? " is-outlined" : ""}`}
                      style={anchorStyle(anchor)}
                      aria-hidden="true"
                    >
                      {showItems && url && (
                        <img
                          src={url}
                          alt=""
                          style={{
                            objectPosition: spriteObjectPosition(anchor),
                          }}
                        />
                      )}
                      {showAnchors && <span>{anchor.label}</span>}
                    </div>
                  );
                })}
            </div>
          </figure>
        ))}
      </div>

      <table className="vm-table cp-table">
        <caption>Anchors in cottage {manifest.cottageVersion}</caption>
        <thead>
          <tr>
            <th scope="col">ID</th>
            <th scope="col">Scene</th>
            <th scope="col">Type</th>
            <th scope="col">Allowed categories</th>
          </tr>
        </thead>
        <tbody>
          {manifest.anchors.map((anchor) => (
            <tr key={anchor.id}>
              <td>
                <code>{anchor.id}</code>
              </td>
              <td>{anchor.scene}</td>
              <td>{anchor.type}</td>
              <td className="cp-cats">
                {anchor.allowedCategories.map((category) => (
                  <Badge key={category}>{category}</Badge>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
