import { useId, useMemo, useState } from "react";
import {
  APPROVED_VISUAL_STATES,
  findVillageLocation,
} from "@frostbound/contracts";
import { VillageExperience } from "../features/village/VillageExperience.js";
import type { VillageAction } from "../features/village/locationActions.js";
import { createMockVillageStateApi } from "../features/village/villageState.js";
import "../components/ui/index.js";
import "./showcase.css";

const TREE_STAGES = APPROVED_VISUAL_STATES.common_tree ?? [];

/**
 * Dev preview of the interactive village (FB-10) and its server-driven
 * visual state (FB-11) at /village. The stage picker drives a mock server;
 * the real client can only read GET /v1/village/state.
 */
export function VillagePreview() {
  const [last, setLast] = useState<string | null>(null);
  const [stage, setStage] = useState(1);
  const stageId = useId();
  // A new mock per stage makes the village refetch immediately.
  const stateApi = useMemo(
    () => createMockVillageStateApi(() => stage),
    [stage],
  );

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
        <p>
          <label htmlFor={stageId}>Mock server: community tree stage </label>
          <select
            id={stageId}
            value={stage}
            onChange={(event) => setStage(Number(event.target.value))}
          >
            {TREE_STAGES.map((state, index) => (
              <option key={state.id} value={index}>
                {index} · {state.label}
              </option>
            ))}
          </select>
        </p>
        <p role="status" className="showcase-eyebrow">
          {last ? `Action: ${last}` : "No action yet"}
        </p>
      </header>
      <VillageExperience onAction={handleAction} stateApi={stateApi} />
    </div>
  );
}
