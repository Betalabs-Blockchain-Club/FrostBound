import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TreePanel } from "./TreePanel.js";

describe("TreePanel (FB-20)", () => {
  it("renders milestone stages, community totals, and zero-point purchase notice", () => {
    const html = renderToStaticMarkup(
      <TreePanel
        treeState={{
          totalCommunityPoints: 30,
          totalContributionsCount: 2,
          currentStage: 1,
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
    expect(html).toContain("Paid POL purchases never award leaderboard points");
  });
});
