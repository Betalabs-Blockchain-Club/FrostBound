import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PlayerAchievement, PlayerLevel } from "@frostbound/contracts";
import { featuredTrophy, TrophyCard } from "./TrophyShowcase.js";

const trophy = (patch: Partial<PlayerAchievement> & { id: string }) =>
  ({
    achievement: {
      id: patch.id,
      title: patch.id,
      description: "Reach player level 2.",
      badgeIcon: "lantern",
    },
    unlocked: false,
    unlockedAt: null,
    progress: 0,
    target: 2,
    ...patch,
  }) as PlayerAchievement;
const level = { level: 1, title: "Newcomer" } as PlayerLevel;
const card = (item: PlayerAchievement) =>
  renderToStaticMarkup(
    <TrophyCard trophy={item} level={level} playerName="Holly" />,
  );

describe("trophy showcase", () => {
  it("features the newest award, or else the closest one", () => {
    const a = trophy({ id: "a", unlocked: true, unlockedAt: "2026-12-01" });
    const b = trophy({ id: "b", unlocked: true, unlockedAt: "2026-12-05" });
    const c = trophy({ id: "c", progress: 1 });
    expect(featuredTrophy([a, b, c])).toBe(b);
    expect(featuredTrophy([trophy({ id: "d" }), c])).toBe(c);
    expect(featuredTrophy([])).toBeNull();
  });

  it("shows a locked trophy with its requirement and no date or praise", () => {
    const html = card(trophy({ id: "x", progress: 1 }));
    expect(html).toContain("Not yet earned");
    expect(html).toContain("Reach player level 2.");
    expect(html).toContain("1 of 2");
    expect(html).not.toContain("Recorded on");
    expect(html).not.toContain("Well done");
  });

  it("shows a date only when the server has one", () => {
    const earned = trophy({ id: "ach_first_spark", unlocked: true });
    expect(card(earned)).not.toContain("Recorded on");
    expect(card({ ...earned, unlockedAt: "2026-12-05T10:00:00Z" })).toContain(
      "5 December 2026",
    );
  });
});
