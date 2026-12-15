import { COTTAGE_MANIFEST } from "@frostbound/contracts";
import { Badge } from "../components/ui/index.js";
import "./showcase.css";
import "./village-map-preview.css";
import "./cottage-preview.css";

/**
 * Sample placements for the preview only. Real placements come from the
 * player's saved cottage configuration (FB-13).
 */

/**
 * Dev preview of the cottage scenes, anchors and decoration sprites
 * (FB-06), at /cottage. Shows anchor boxes and sample items placed in
 * them. Choosing and saving decorations is FB-13.
 */
export function CottagePreview() {
  const manifest = COTTAGE_MANIFEST;
  return (
    <div className="showcase">
      <header>
        <p className="showcase-eyebrow">
          Preview · cottage {manifest.cottageVersion}
        </p>
        <h1>Cottage &amp; decoration slots</h1>
      </header>

      <table className="vm-table cp-table">
        <caption>Anchors in cottage {manifest.cottageVersion}</caption>
        <thead>
          <tr>
            <th scope="col">ID</th>
            <th scope="col">Scene</th>
            <th scope="col">Name</th>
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
              <td>{anchor.label}</td>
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
