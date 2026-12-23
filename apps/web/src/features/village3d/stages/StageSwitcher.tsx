import type { VillageStage } from "./stages.js";

/** `?stage=2` starts a preview there. */
export function initialStage(search: string): VillageStage | null {
  const value = Number(new URLSearchParams(search).get("stage") ?? NaN);
  return Number.isInteger(value) && value >= 1 && value <= 4
    ? (value as VillageStage)
    : null;
}
