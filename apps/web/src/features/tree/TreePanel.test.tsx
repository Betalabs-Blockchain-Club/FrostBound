import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TreePanel } from "./TreePanel.js";

describe("TreePanel (FB-20)", () => {
  it("renders milestone stages, community level, and the gift notice", () => {
    const html = renderToStaticMarkup(
      <TreePanel
        treeState={{
          eligiblePlayers: 10,
          communityLevel: 15,
          averageLevel: 1.5,
          nextStageAt: 23,
          totalContributionsCount: 2,
          currentStage: 2,
          visualStateId: "tree_stage_1",
          milestones: [
            {
              id: "milestone_seedling",
              stage: 0,
              visualStateId: "tree_stage_0",
              title: "Quiet Pine",
              description: "Ready",
              thresholdPoints: 0,
              unlocked: true,
            },
            {
              id: "milestone_first_glow",
              stage: 1,
              visualStateId: "tree_stage_1",
              title: "First Warm Glow",
              description: "Lit",
              thresholdPoints: 30,
              unlocked: true,
            },
          ],
          nextMilestone: null,
        }}
        balances={[{ resource: "lanterns", quantity: 2 }]}
      />,
    );

    expect(html).toContain("Common Christmas Tree");
    expect(html).toContain("tree_stage_1");
    expect(html).toContain("First Warm Glow");
    expect(html).toContain("Awakening");
    expect(html).toContain("Give Snowflakes to the village");
    expect(html).toContain("counts toward");
  });

  it("shows the top donors and what you have given", () => {
    const html = renderToStaticMarkup(
      <TreePanel
        treeState={{
          eligiblePlayers: 3,
          communityLevel: 40,
          averageLevel: 1,
          nextStageAt: 3000,
          totalContributionsCount: 3,
          currentStage: 1,
          visualStateId: "tree_stage_0",
          milestones: [],
          nextMilestone: null,
        }}
        balances={[{ resource: "snowflakes", quantity: 500 }]}
        donors={{
          donors: [
            { rank: 1, displayNameOrAlias: "Bo", total: 200, isYou: false },
            { rank: 2, displayNameOrAlias: "Ada", total: 150, isYou: true },
          ],
          you: { total: 150, rank: 2 },
          villageTotal: 350,
        }}
      />,
    );
    expect(html).toContain("Top donors");
    expect(html).toContain("1. Bo");
    expect(html).toContain("2. Ada (you)");
    expect(html).toContain("(place 2)");
    expect(html).toContain("350");
  });

  it("invites the first gift when nobody has given", () => {
    const html = renderToStaticMarkup(
      <TreePanel
        treeState={{
          eligiblePlayers: 1,
          communityLevel: 0,
          averageLevel: 1,
          nextStageAt: 3000,
          totalContributionsCount: 0,
          currentStage: 1,
          visualStateId: "tree_stage_0",
          milestones: [],
          nextMilestone: null,
        }}
        balances={[{ resource: "snowflakes", quantity: 5 }]}
        donors={{ donors: [], you: { total: 0, rank: null }, villageTotal: 0 }}
      />,
    );
    expect(html).toContain("Be the first");
  });
});
