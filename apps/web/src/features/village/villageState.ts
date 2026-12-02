import { useCallback, useEffect, useRef, useState } from "react";
import {
  isApprovedVisualState,
  validateVillageState,
  villageStateForTreeStage,
  VILLAGE_MAP_MANIFEST,
  type VillageMapManifest,
  type VillageState,
} from "@frostbound/contracts";
import { requestApi } from "../../lib/api.js";
import squareFestivalUrl from "../../assets/village/overlays/square_festival.svg";
import squareLanternsUrl from "../../assets/village/overlays/square_lanterns.svg";
import tree1Url from "../../assets/village/overlays/tree_stage_1.svg";
import tree2Url from "../../assets/village/overlays/tree_stage_2.svg";
import tree3Url from "../../assets/village/overlays/tree_stage_3.svg";
import tree4Url from "../../assets/village/overlays/tree_stage_4.svg";

export interface VillageStateApi {
  getState(): Promise<VillageState>;
}

/** Reads `GET /v1/village/state`. There is deliberately no write method. */
export function createVillageStateApi(
  options: { fetcher?: typeof fetch; baseUrl?: string } = {},
): VillageStateApi {
  return {
    async getState() {
      const result = await requestApi<VillageState>(
        "/v1/village/state",
        {},
        options.fetcher,
        options.baseUrl,
      );
      return result.data;
    },
  };
}

/**
 * Development stand-in for the server: returns the state the server would
 * derive for a given community tree stage.
 */
export function createMockVillageStateApi(
  getStage: () => number,
): VillageStateApi {
  let version = 0;
  let lastStage: number | null = null;
  return {
    async getState() {
      const stage = getStage();
      if (lastStage !== null && stage !== lastStage) version += 1;
      lastStage = stage;
      return villageStateForTreeStage(stage, { stateVersion: version });
    },
  };
}

/** Authored overlay art and how far it bleeds past its hotspot (px at reference size). */
interface OverlayArt {
  url: string;
  bleed: { left: number; top: number; right: number; bottom: number };
}

const TREE_BLEED = { left: 48, top: 70, right: 48, bottom: 0 };
const SQUARE_BLEED = { left: 24, top: 24, right: 24, bottom: 24 };

const OVERLAY_ART: Record<string, OverlayArt> = {
  tree_stage_1: { url: tree1Url, bleed: TREE_BLEED },
  tree_stage_2: { url: tree2Url, bleed: TREE_BLEED },
  tree_stage_3: { url: tree3Url, bleed: TREE_BLEED },
  tree_stage_4: { url: tree4Url, bleed: TREE_BLEED },
  square_lanterns: { url: squareLanternsUrl, bleed: SQUARE_BLEED },
  square_festival: { url: squareFestivalUrl, bleed: SQUARE_BLEED },
};

export interface VillageOverlay {
  locationId: string;
  visualStateId: string;
  url: string;
  style: { left: string; top: string; width: string; height: string };
}

/**
 * Overlays to draw for a state: only approved visual states for known
 * locations that have authored art. Anything else is ignored, so a bad or
 * tampered response can never put arbitrary visuals on the map.
 */
export function overlaysFor(
  state: VillageState | null,
  manifest: VillageMapManifest = VILLAGE_MAP_MANIFEST,
): VillageOverlay[] {
  if (!state) return [];
  const { width: rw, height: rh } = manifest.reference;
  const overlays: VillageOverlay[] = [];
  for (const entry of state.locations) {
    const location = manifest.locations.find((l) => l.id === entry.id);
    const id = entry.visualStateId;
    if (!location || !id || !isApprovedVisualState(entry.id, id)) continue;
    const art = OVERLAY_ART[id];
    if (!art) continue;
    const { x, y, width, height } = location.hotspot;
    const { left, top, right, bottom } = art.bleed;
    const pct = (n: number) => `${Math.round(n * 1000) / 1000}%`;
    overlays.push({
      locationId: entry.id,
      visualStateId: id,
      url: art.url,
      style: {
        left: pct(x - (left / rw) * 100),
        top: pct(y - (top / rh) * 100),
        width: pct(width + ((left + right) / rw) * 100),
        height: pct(height + ((top + bottom) / rh) * 100),
      },
    });
  }
  return overlays;
}

/**
 * Loads village state, refreshes it periodically and when the tab regains
 * focus, and keeps the last valid state if a response fails validation.
 */
export function useVillageState(
  api: VillageStateApi | undefined,
  pollMs = 30_000,
): { state: VillageState | null; refresh: () => Promise<void> } {
  const [state, setState] = useState<VillageState | null>(null);
  const requestSeq = useRef(0);

  const refresh = useCallback(async () => {
    if (!api) return;
    const seq = ++requestSeq.current;
    try {
      const next = await api.getState();
      // Drop responses overtaken by a newer request, and invalid ones.
      if (seq !== requestSeq.current) return;
      if (!validateVillageState(next).valid) return;
      setState(next);
    } catch {
      /* keep showing the last known state */
    }
  }, [api]);

  useEffect(() => {
    if (!api) return;
    void refresh();
    const timer = setInterval(() => void refresh(), pollMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [api, pollMs, refresh]);

  return { state, refresh };
}
