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

  it("gives every row a button that copies that player's ID, without printing the ID", () => {
    const html = renderToStaticMarkup(
      <LeaderboardPanel
        snapshot={
          {
            generatedAt: "2026-12-25T00:00:00.000Z",
            entries: [
              {
                rank: 1,
                playerId: "player_secret_id_1",
                displayNameOrAlias: "Ace",
                avatarId: "avatar_01",
                level: 1,
                title: "Newcomer",
                lifetimeSpent: 0,
                achievementCount: 0,
              },
            ],
          } as never
        }
        achievements={[]}
      />,
    );
    expect(html).toContain("Player ID");
    expect(html).toContain('aria-label="Copy Player ID of Ace"');
    expect(html).not.toContain("player_secret_id_1");
  });

  it("shows an email under the name only when staff are given them", () => {
    const snapshot = {
      generatedAt: "2026-12-25T00:00:00.000Z",
      entries: [
        {
          rank: 1,
          playerId: "player_one",
          displayNameOrAlias: "Ace",
          avatarId: "avatar_01",
          level: 1,
          title: "Newcomer",
          lifetimeSpent: 0,
          achievementCount: 0,
        },
      ],
    } as never;
    const without = renderToStaticMarkup(
      <LeaderboardPanel snapshot={snapshot} achievements={[]} />,
    );
    expect(without).not.toContain("fb-leaderboard__email");
    const withEmail = renderToStaticMarkup(
      <LeaderboardPanel
        snapshot={snapshot}
        achievements={[]}
        emails={{ player_one: "ace@example.test" }}
      />,
    );
    expect(withEmail).toContain("ace@example.test");
    expect(withEmail).toContain("fb-leaderboard__email");
  });

  it("says how many players are shown and offers more only while some remain", () => {
    const entry = (n: number) => ({
      rank: n,
      playerId: `player_${n}`,
      displayNameOrAlias: `Villager ${n}`,
      avatarId: "avatar_01",
      level: 1,
      title: "Newcomer",
      lifetimeSpent: 0,
      achievementCount: 0,
    });
    const snapshot = (total: number) =>
      ({
        generatedAt: "2026-12-26T00:00:00.000Z",
        entries: [entry(1), entry(2)],
        total,
      }) as never;
    const partial = renderToStaticMarkup(
      <LeaderboardPanel
        snapshot={snapshot(5)}
        achievements={[]}
        onMore={() => undefined}
      />,
    );
    expect(partial).toContain("Showing 2 of 5 players");
    expect(partial).toContain("Show more");
    const complete = renderToStaticMarkup(
      <LeaderboardPanel
        snapshot={snapshot(2)}
        achievements={[]}
        onMore={() => undefined}
      />,
    );
    expect(complete).toContain("Showing 2 of 2 players");
    expect(complete).not.toContain("Show more");
  });
});
