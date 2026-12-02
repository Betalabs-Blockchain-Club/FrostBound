import type { ISODateTime } from "./index.js";
import { VILLAGE_MAP_MANIFEST, type VillageMapManifest } from "./village.js";

/**
 * Public, server-authoritative village state (FB-11).
 *
 * The server decides which authored visual state each shared space shows
 * (for example how lit the Common Tree is) from validated game state such
 * as community milestones. Clients only read it and may only render states
 * from the approved registry below; there is no way to submit one.
 */

export type VillageLighting =
  "lighting_dim" | "lighting_warm" | "lighting_festival";

export interface VisualStateDefinition {
  id: string;
  label: string;
}

/** Approved visual states per location. Anything else is rejected. */
export const APPROVED_VISUAL_STATES: Readonly<
  Record<string, readonly VisualStateDefinition[]>
> = {
  common_tree: [
    { id: "tree_stage_0", label: "Quiet Pine" },
    { id: "tree_stage_1", label: "First Warm Glow" },
    { id: "tree_stage_2", label: "Garland & Bells" },
    { id: "tree_stage_3", label: "Starlight Canopy" },
    { id: "tree_stage_4", label: "Winter Village Beacon" },
  ],
  village_square: [
    { id: "square_quiet", label: "Quiet square" },
    { id: "square_lanterns", label: "Lanterns strung" },
    { id: "square_festival", label: "Festival night" },
  ],
};

export const APPROVED_LIGHTING: readonly VillageLighting[] = [
  "lighting_dim",
  "lighting_warm",
  "lighting_festival",
];

export interface VillageLocationState {
  id: string;
  enabled: boolean;
  /** Present only for locations with authored visual states. */
  visualStateId?: string;
}

export interface VillageState {
  mapVersion: string;
  /** Increases whenever the server's view of the village changes. */
  stateVersion: number;
  lighting: VillageLighting;
  locations: readonly VillageLocationState[];
  updatedAt: ISODateTime;
}

export function isApprovedVisualState(
  locationId: string,
  visualStateId: string,
): boolean {
  return (APPROVED_VISUAL_STATES[locationId] ?? []).some(
    (state) => state.id === visualStateId,
  );
}

export function visualStateLabel(
  locationId: string,
  visualStateId: string,
): string | undefined {
  return APPROVED_VISUAL_STATES[locationId]?.find(
    (state) => state.id === visualStateId,
  )?.label;
}

/**
 * Checks a village state against the map manifest and the approved
 * registry. The server runs it before responding; the client runs it
 * before rendering.
 */
export function validateVillageState(
  state: VillageState,
  manifest: VillageMapManifest = VILLAGE_MAP_MANIFEST,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (state.mapVersion !== manifest.mapVersion)
    errors.push(
      `State is for map ${state.mapVersion}, expected ${manifest.mapVersion}`,
    );
  if (!Number.isInteger(state.stateVersion) || state.stateVersion < 0)
    errors.push("stateVersion must be a non-negative integer");
  if (!APPROVED_LIGHTING.includes(state.lighting))
    errors.push(`Lighting ${String(state.lighting)} is not approved`);

  const known = new Set(manifest.locations.map((l) => l.id));
  const seen = new Set<string>();
  for (const location of state.locations) {
    if (!known.has(location.id)) errors.push(`Unknown location ${location.id}`);
    if (seen.has(location.id)) errors.push(`Duplicate location ${location.id}`);
    seen.add(location.id);
    if (
      location.visualStateId !== undefined &&
      !isApprovedVisualState(location.id, location.visualStateId)
    )
      errors.push(
        `Visual state ${location.visualStateId} is not approved for ${location.id}`,
      );
  }
  for (const id of known)
    if (!seen.has(id)) errors.push(`Missing location ${id}`);

  return { valid: errors.length === 0, errors };
}

/**
 * Builds a village state from a community tree stage (0–4). This is the
 * shared mapping the server uses; it is also handy for seeds and mocks.
 */
export function villageStateForTreeStage(
  stage: number,
  options: {
    stateVersion?: number;
    updatedAt?: ISODateTime;
    manifest?: VillageMapManifest;
  } = {},
): VillageState {
  const manifest = options.manifest ?? VILLAGE_MAP_MANIFEST;
  const s = Math.max(0, Math.min(4, Math.trunc(stage)));
  const square =
    s >= 4 ? "square_festival" : s >= 2 ? "square_lanterns" : "square_quiet";
  const lighting: VillageLighting =
    s >= 4 ? "lighting_festival" : s >= 2 ? "lighting_warm" : "lighting_dim";

  return {
    mapVersion: manifest.mapVersion,
    stateVersion: options.stateVersion ?? s,
    lighting,
    updatedAt: options.updatedAt ?? "2026-12-01T00:00:00.000Z",
    locations: manifest.locations.map((location) => {
      if (location.id === "common_tree")
        return {
          id: location.id,
          enabled: location.enabled,
          visualStateId: `tree_stage_${s}`,
        };
      if (location.id === "village_square")
        return {
          id: location.id,
          enabled: location.enabled,
          visualStateId: square,
        };
      return { id: location.id, enabled: location.enabled };
    }),
  };
}

/** Development seed: early event, first community milestone reached. */
export const VILLAGE_STATE_SEED: VillageState = villageStateForTreeStage(1);
