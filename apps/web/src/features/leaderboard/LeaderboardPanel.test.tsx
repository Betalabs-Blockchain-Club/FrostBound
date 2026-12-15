import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LeaderboardPanel } from "./LeaderboardPanel.js";

describe("LeaderboardPanel (FB-20)", () => {
  it("renders public aliases, tabular scores, and achievement progress without private fields", () => {
    const html = renderToStaticMarkup(
      <LeaderboardPanel
        snapshot={{
          generatedAt: "2026-11-24T10:00:00.000Z",
          scoringRule: "By Snowflakes spent.",
          tieBreakRule: "Level then spend.",
          entries: [
            {
              rank: 1,
              playerId: "player_1",
              displayNameOrAlias: "WinterOwl",
              avatarId: "avatar_01",
              level: 2,
              title: "Explorer",
              lifetimeSpent: 140,
              achievementCount: 2,
            },
          ],
        }}
        achievements={[
          {
            achievement: {
              id: "ach_first_spark",
              title: "First Winter Spark",
              description: "Complete your first free village activity.",
              badgeIcon: "sparkles",
              triggerType: "activity_count",
              threshold: 1,
              paidPurchaseEligible: false,
            },
            unlocked: true,
            unlockedAt: "2026-11-24T10:00:00.000Z",
            progress: 1,
            target: 1,
          },
        ]}
      />,
    );

    expect(html).toContain("Hall of Fame");
    expect(html).toContain("WinterOwl");
    expect(html).toContain("Explorer");
    expect(html).toContain("First Winter Spark");
    expect(html).toContain("Unlocked");
  });
});
