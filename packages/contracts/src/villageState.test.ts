import { describe, expect, it } from "vitest";
import {
  isApprovedVisualState,
  validateVillageState,
  VILLAGE_MAP_MANIFEST,
  VILLAGE_STATE_SEED,
  villageStateForTreeStage,
  visualStateLabel,
  type VillageState,
} from "./index.js";

const clone = (): VillageState => structuredClone(VILLAGE_STATE_SEED);

describe("village state", () => {
  it("provides a valid development seed", () => {
    expect(validateVillageState(VILLAGE_STATE_SEED)).toEqual({
      valid: true,
      errors: [],
    });
  });

  it("covers every manifest location exactly once", () => {
    expect(VILLAGE_STATE_SEED.locations.map((l) => l.id)).toEqual(
      VILLAGE_MAP_MANIFEST.locations.map((l) => l.id),
    );
  });

  it.each([0, 1, 2, 3, 4])("stage %i produces a valid state", (stage) => {
    expect(validateVillageState(villageStateForTreeStage(stage)).valid).toBe(
      true,
    );
  });

  it("clamps out-of-range stages", () => {
    expect(
      villageStateForTreeStage(99).locations.find((l) => l.id === "common_tree")
        ?.visualStateId,
    ).toBe("tree_stage_4");
    expect(villageStateForTreeStage(-3).lighting).toBe("lighting_dim");
  });

  it("knows approved states and their labels", () => {
    expect(isApprovedVisualState("common_tree", "tree_stage_3")).toBe(true);
    expect(isApprovedVisualState("common_tree", "square_festival")).toBe(false);
    expect(isApprovedVisualState("frozen_lake", "anything")).toBe(false);
    expect(visualStateLabel("common_tree", "tree_stage_1")).toBe(
      "First Warm Glow",
    );
  });

  describe("validator", () => {
    it("rejects unapproved visual states", () => {
      const state = clone();
      state.locations = state.locations.map((l) =>
        l.id === "common_tree" ? { ...l, visualStateId: "tree_on_fire" } : l,
      );
      expect(validateVillageState(state).errors.join()).toMatch(
        /tree_on_fire is not approved/,
      );
    });

    it("rejects visual states on locations that have none", () => {
      const state = clone();
      state.locations = state.locations.map((l) =>
        l.id === "frozen_lake" ? { ...l, visualStateId: "tree_stage_1" } : l,
      );
      expect(validateVillageState(state).valid).toBe(false);
    });

    it("rejects unknown, missing and duplicate locations", () => {
      const state = clone();
      state.locations = [
        ...state.locations.slice(1),
        state.locations[1]!,
        { id: "dragon_lair", enabled: true },
      ];
      const errors = validateVillageState(state).errors.join();
      expect(errors).toMatch(/Unknown location dragon_lair/);
      expect(errors).toMatch(/Missing location pine_woods/);
      expect(errors).toMatch(/Duplicate location/);
    });

    it("rejects bad lighting, versions and map versions", () => {
      const state = {
        ...clone(),
        lighting: "lighting_disco" as never,
        stateVersion: -1,
        mapVersion: "v9",
      };
      const errors = validateVillageState(state).errors.join();
      expect(errors).toMatch(/lighting_disco/);
      expect(errors).toMatch(/stateVersion/);
      expect(errors).toMatch(/map v9/);
    });
  });
});
