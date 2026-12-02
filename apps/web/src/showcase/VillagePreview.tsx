import { useState } from "react";
import { findVillageLocation } from "@frostbound/contracts";
import { VillageExperience } from "../features/village/VillageExperience.js";
import type { VillageAction } from "../features/village/locationActions.js";
import "../components/ui/index.js";
import "./showcase.css";

/**
 * Dev preview of the interactive village (FB-10) at /village. Actions are
 * only reported here; the app shell (FB-09) routes them to feature screens.
 */
export function VillagePreview() {
  const [last, setLast] = useState<string | null>(null);

  function handleAction(action: VillageAction, locationId: string) {
    const place = findVillageLocation(locationId)?.label ?? locationId;
    setLast(`${place} → ${action}`);
  }

  return (
    <div className="showcase">
      <header>
        <p className="showcase-eyebrow">Preview · interactive village</p>
        <h1>FROSTBOUND village</h1>
        <p>
          Choose a place on the map or in the list. Press <kbd>Esc</kbd> to
          close a panel.
        </p>
        <p role="status" className="showcase-eyebrow">
          {last ? `Action: ${last}` : "No action yet"}
        </p>
      </header>
      <VillageExperience onAction={handleAction} />
    </div>
  );
}
