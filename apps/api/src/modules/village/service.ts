import {
  validateVillageState,
  villageStateForTreeStage,
  type TreeState,
  type VillageState,
} from "@frostbound/contracts";

export interface TreeStateSource {
  getTreeState(): TreeState;
}

/**
 * Derives the public village state (FB-11) from server-side game state.
 * Today that is the Common Tree's community milestone (FB-20); more
 * sources (enabled features, events) can feed in here later.
 *
 * Only this service decides visual states, and every state it returns is
 * checked against the approved registry first.
 */
export class VillageStateService {
  private version = 0;
  private signature: string | null = null;
  private updatedAt: string;

  constructor(
    private readonly tree: TreeStateSource,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.updatedAt = this.now().toISOString();
  }

  getState(): VillageState {
    const tree = this.tree.getTreeState();
    const derived = villageStateForTreeStage(tree.currentStage);
    const locations = derived.locations.map((location) =>
      location.id === "common_tree"
        ? { ...location, visualStateId: tree.visualStateId }
        : location,
    );

    // Bump the version only when what players see actually changes.
    const signature = JSON.stringify([derived.lighting, locations]);
    if (signature !== this.signature) {
      if (this.signature !== null) this.version += 1;
      this.signature = signature;
      this.updatedAt = this.now().toISOString();
    }

    const state: VillageState = {
      ...derived,
      stateVersion: this.version,
      updatedAt: this.updatedAt,
      locations,
    };

    const { valid, errors } = validateVillageState(state);
    if (!valid)
      throw new Error(`Derived village state is invalid: ${errors.join("; ")}`);
    return state;
  }
}
