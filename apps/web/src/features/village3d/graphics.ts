import { isPhoneNow } from "./mobileLayout.js";
import { useSyncExternalStore } from "react";

/**
 * Graphics quality. One shared setting read by the scene (render scale,
 * shadows, snow, trees) and by the player menu (to change it).
 *
 * `auto` picks a tier from the device and steps it down while the frame rate
 * stays low; the player can also pin a tier. Only cost changes between tiers:
 * the same village, lights and snow are drawn, just fewer and smaller.
 */
export type GraphicsTier = "low" | "medium" | "high";
export type GraphicsPreference = "auto" | GraphicsTier;

export interface GraphicsProfile {
  tier: GraphicsTier;
  /** Render scale range handed to the canvas. */
  dpr: [number, number];
  shadows: boolean;
  shadowMapSize: number;
  /** The lighter snowfall (fewer flakes per layer). */
  lightSnow: boolean;
  /** Share of the forest that is drawn. */
  trees: number;
}

export const PROFILES: Record<GraphicsTier, GraphicsProfile> = {
  low: {
    tier: "low",
    dpr: [1, 1],
    shadows: false,
    shadowMapSize: 1024,
    lightSnow: true,
    trees: 0.6,
  },
  medium: {
    tier: "medium",
    dpr: [1, 1.25],
    shadows: true,
    shadowMapSize: 1024,
    lightSnow: true,
    trees: 0.8,
  },
  high: {
    tier: "high",
    dpr: [1, 1.5],
    shadows: true,
    shadowMapSize: 2048,
    lightSnow: false,
    trees: 1,
  },
};

const ORDER: GraphicsTier[] = ["low", "medium", "high"];
const KEY = "fb:graphics";

/** What the device suggests, before any step down. */
export function detectTier(
  env: {
    width: number;
    memory?: number | undefined;
    cores?: number | undefined;
    saveData?: boolean | undefined;
    /** A phone, in either orientation (a landscape phone is wider than 760). */
    phone?: boolean | undefined;
  } = readEnvironment(),
): GraphicsTier {
  if (env.saveData || env.phone || env.width <= 760) return "low";
  if ((env.memory ?? 8) <= 4 || (env.cores ?? 8) <= 4) return "medium";
  return "high";
}

function readEnvironment() {
  if (typeof window === "undefined") return { width: 1280 };
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return {
    width: window.innerWidth,
    memory: nav.deviceMemory,
    cores: nav.hardwareConcurrency,
    saveData: nav.connection?.saveData,
    phone: isPhoneNow(),
  };
}

function readPreference(): GraphicsPreference {
  try {
    const value = window.localStorage.getItem(KEY);
    if (value === "low" || value === "medium" || value === "high") return value;
  } catch {
    // Storage can be blocked; auto is the safe answer.
  }
  return "auto";
}

let preference: GraphicsPreference =
  typeof window === "undefined" ? "auto" : readPreference();
let autoTier: GraphicsTier = detectTier();
let snapshot = compute();
const listeners = new Set<() => void>();

function compute() {
  const tier = preference === "auto" ? autoTier : preference;
  return { preference, profile: PROFILES[tier] };
}

function publish() {
  snapshot = compute();
  for (const listener of listeners) listener();
}

export function setGraphicsPreference(next: GraphicsPreference): void {
  preference = next;
  autoTier = detectTier();
  try {
    if (next === "auto") window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, next);
  } catch {
    // Not persisted; still applies for this visit.
  }
  publish();
}

/** The frame rate stayed low: one tier down, in auto only. Never below low. */
export function stepGraphicsDown(): void {
  if (preference !== "auto") return;
  const index = ORDER.indexOf(autoTier);
  if (index <= 0) return;
  autoTier = ORDER[index - 1]!;
  publish();
}

export function getGraphics() {
  return snapshot;
}

export function useGraphics() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getGraphics,
    getGraphics,
  );
}
