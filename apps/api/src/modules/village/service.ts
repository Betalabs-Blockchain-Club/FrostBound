import {
  VILLAGE_MAP_MANIFEST,
  type TreeState,
  type VillageState,
  type VillageVisualStateId,
} from "@frostbound/contracts";
import { TREE_MILESTONE_RULES } from "../progression/config.js";

export class VillageStateService {
  private readonly locationStates = new Map<string, Set<VillageVisualStateId>>([
    ["common_tree", new Set(["tree_stage_0"])],
  ]);
  private updatedAt: string;

  constructor(now: () => Date = () => new Date()) {
    this.updatedAt = now().toISOString();
  }

  getPublicState(): VillageState {
    return {
      mapVersion: VILLAGE_MAP_MANIFEST.mapVersion,
      locations: VILLAGE_MAP_MANIFEST.locations
        .filter((location) => location.enabled)
        .map((location) => ({
          locationId: location.id,
          visualStateIds: [
            ...(this.locationStates.get(location.id) ?? new Set()),
          ],
        })),
      updatedAt: this.updatedAt,
    };
  }

  syncTreeState(treeState: TreeState, now: Date = new Date()): VillageState {
    const milestone = TREE_MILESTONE_RULES.find(
      (candidate) =>
        candidate.stage === treeState.currentStage &&
        candidate.visualStateId === treeState.visualStateId,
    );
    if (!milestone)
      throw new Error("Tree state does not match an approved milestone");
    const location = VILLAGE_MAP_MANIFEST.locations.find(
      (candidate) => candidate.id === "common_tree" && candidate.enabled,
    );
    if (!location)
      throw new Error("Tree milestone references an unavailable location");
    this.locationStates.set(
      location.id,
      new Set([milestone.visualStateId as VillageVisualStateId]),
    );
    this.updatedAt = now.toISOString();
    return this.getPublicState();
  }
}
