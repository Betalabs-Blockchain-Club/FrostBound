import type { Server } from "node:http";
import {
  isApprovedVisualState,
  validateVillageState,
  type TreeState,
} from "@frostbound/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { createApiServer } from "../../server.js";
import { TREE_MILESTONE_RULES } from "../progression/config.js";
import { VillageStateService, type TreeStateSource } from "./service.js";

function treeAt(stage: number, visualStateId = `tree_stage_${stage}`) {
  const state = {
    totalCommunityPoints: 0,
    totalContributionsCount: 0,
    currentStage: stage,
    visualStateId,
    milestones: [],
    nextMilestone: null,
  } satisfies TreeState;
  return state;
}

class StubTree implements TreeStateSource {
  constructor(public state: TreeState = treeAt(0)) {}
  getTreeState() {
    return this.state;
  }
}

const locationState = (
  state: ReturnType<VillageStateService["getState"]>,
  id: string,
) => state.locations.find((l) => l.id === id);

describe("VillageStateService", () => {
  it.each([
    [0, "tree_stage_0", "square_quiet", "lighting_dim"],
    [1, "tree_stage_1", "square_quiet", "lighting_dim"],
    [2, "tree_stage_2", "square_lanterns", "lighting_warm"],
    [3, "tree_stage_3", "square_lanterns", "lighting_warm"],
    [4, "tree_stage_4", "square_festival", "lighting_festival"],
  ])("tree stage %i gives %s, %s and %s", (stage, tree, square, lighting) => {
    const state = new VillageStateService(
      new StubTree(treeAt(stage)),
    ).getState();
    expect(validateVillageState(state).valid).toBe(true);
    expect(locationState(state, "common_tree")?.visualStateId).toBe(tree);
    expect(locationState(state, "village_square")?.visualStateId).toBe(square);
    expect(state.lighting).toBe(lighting);
  });

  it("only bumps the version when the visible state changes", () => {
    const tree = new StubTree(treeAt(0));
    const service = new VillageStateService(tree);
    expect(service.getState().stateVersion).toBe(0);
    expect(service.getState().stateVersion).toBe(0);
    tree.state = treeAt(1);
    expect(service.getState().stateVersion).toBe(1);
    expect(service.getState().stateVersion).toBe(1);
  });

  it("refuses to publish a visual state that is not approved", () => {
    const service = new VillageStateService(
      new StubTree(treeAt(2, "tree_on_fire")),
    );
    expect(() => service.getState()).toThrow(/not approved/);
  });

  it("covers every Common Tree milestone in the progression config", () => {
    for (const rule of TREE_MILESTONE_RULES)
      expect(
        isApprovedVisualState("common_tree", rule.visualStateId),
        rule.visualStateId,
      ).toBe(true);
  });
});

describe("GET /v1/village/state", () => {
  let server: Server | undefined;
  afterEach(
    () =>
      new Promise<void>((resolve) =>
        server ? server.close(() => resolve()) : resolve(),
      ),
  );

  async function start(tree: StubTree) {
    server = createApiServer({ village: new VillageStateService(tree) });
    await new Promise<void>((resolve) => server!.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no port");
    return `http://127.0.0.1:${address.port}/v1/village/state`;
  }

  it("is public and reflects server state as it changes", async () => {
    const tree = new StubTree(treeAt(1));
    const url = await start(tree);

    const first = await fetch(url);
    expect(first.status).toBe(200);
    const body = await first.json();
    expect(validateVillageState(body.data).valid).toBe(true);
    expect(locationState(body.data, "common_tree")?.visualStateId).toBe(
      "tree_stage_1",
    );

    tree.state = treeAt(4);
    const second = await (await fetch(url)).json();
    expect(locationState(second.data, "common_tree")?.visualStateId).toBe(
      "tree_stage_4",
    );
    expect(second.data.stateVersion).toBeGreaterThan(body.data.stateVersion);
  });

  it("contains no player data", async () => {
    const url = await start(new StubTree(treeAt(2)));
    const text = await (await fetch(url)).text();
    expect(text).not.toMatch(/playerId|displayName|email|wallet|authUid|@/i);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])(
    "refuses %s so clients cannot set visual states",
    async (method) => {
      const tree = new StubTree(treeAt(0));
      const url = await start(tree);
      const response = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          lighting: "lighting_festival",
          locations: [{ id: "common_tree", visualStateId: "tree_stage_4" }],
        }),
      });
      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("GET");
      expect((await response.json()).error.code).toBe("METHOD_NOT_ALLOWED");

      const after = await (await fetch(url)).json();
      expect(locationState(after.data, "common_tree")?.visualStateId).toBe(
        "tree_stage_0",
      );
    },
  );
});
