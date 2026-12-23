import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AdminNav } from "./AdminNav.js";
import {
  EventsSection,
  GameHistory,
  GameplaySection,
  ShopsSection,
  VillageSection,
  type GameOverview,
} from "./GameOps.js";
import { ADMIN_SECTIONS, sectionForPath, sectionsFor } from "./sections.js";

const game: GameOverview = {
  settings: {
    stage: null,
    quests: {},
    rotation: {},
    story: {},
    activities: {},
    events: {},
    announcements: {
      note_1: { enabled: true, title: "Skate night", body: "Tonight at 7" },
    },
    items: {},
  } as unknown as GameOverview["settings"],
  village: {
    stage: 2,
    mode: "manual",
    automaticStage: 1,
    communityLevel: 3,
    nextStageAt: 5,
    thresholds: [1, 3, 5],
  },
  quests: [],
  story: [],
  activities: [{ id: "skating", name: "Skating", enabled: true }],
  items: [
    {
      id: "a",
      name: "Red Scarf",
      category: "wardrobe",
      price: 12,
      enabled: true,
    },
    { id: "b", name: "Gold Star", category: "tree", price: 30, enabled: false },
  ],
  history: [
    {
      id: "h1",
      at: "2026-12-16T10:00:00.000Z",
      actorId: "admin_1",
      section: "stage",
      target: "village",
      previous: null,
      next: { stage: 2 },
      reason: "Festive night",
    },
  ] as unknown as GameOverview["history"],
};

describe("admin sections", () => {
  it("lists the seven sections, with Chain separate and admin-only", () => {
    expect(ADMIN_SECTIONS.map((s) => s.label)).toEqual([
      "Overview",
      "Village",
      "Gameplay",
      "Events",
      "Shops",
      "Moderation",
      "Chain",
    ]);
    expect(sectionsFor(["admin"])).toHaveLength(7);
    expect(sectionsFor(["moderator"]).map((s) => s.label)).toEqual([
      "Overview",
      "Moderation",
    ]);
    expect(sectionForPath("/admin/shops").id).toBe("shops");
    expect(sectionForPath("/admin/nonsense").id).toBe("overview");
  });

  it("marks the current page and shows how many reports wait", () => {
    const html = renderToStaticMarkup(
      <AdminNav
        path="/admin/village"
        roles={["admin"]}
        badges={{ moderation: 3 }}
      />,
    );
    expect(html).toContain('href="/admin/village" aria-current="page"');
    expect(html).toContain('href="/admin/chain"');
    expect(html).toContain('aria-label="3 waiting"');
  });
});

describe("game controls by section", () => {
  const save = vi.fn();
  it("keeps the global stage actions apart, with confirmation, and says the mode", () => {
    const html = renderToStaticMarkup(
      <VillageSection
        game={game}
        save={save}
        needReason={() => true}
        onPreview={vi.fn()}
      />,
    );
    expect(html).toContain("Manual override");
    expect(html).toContain("Preview 4");
    expect(html).toContain("Change the stage for all players");
    expect(html).toContain('data-tone="global"');
    expect(html).toContain("Apply to all players");
    expect(html).toContain("Return to automatic");
    expect(html).not.toContain("Daily quests");
    expect(html).not.toContain("Shop catalogue");
  });

  it("shows quests and the storyline, with search, on the gameplay page", () => {
    const html = renderToStaticMarkup(
      <GameplaySection game={game} save={save} />,
    );
    expect(html).toContain("Daily rotation");
    expect(html).toContain("Find a quest");
    expect(html).toContain("Storyline");
    expect(html).toContain("Add a mission");
    expect(html).not.toContain("Announcements");
  });

  it("shows announcements, and no activity or event on/off controls, on the events page", () => {
    const html = renderToStaticMarkup(
      <EventsSection game={game} save={save} />,
    );
    expect(html).not.toContain("On now");
    expect(html).not.toContain("lantern walk");
    expect(html).not.toContain("Skating");
    expect(html).not.toContain("Save schedule");
    expect(html).not.toMatch(/Enable|Disable/);
    expect(html).toContain("Skate night");
    expect(html).toContain("Publish announcement");
    expect(html).toContain("Remove");
    expect(html).not.toContain("Shop catalogue");
  });

  it("groups the shop by category with counts, status and search", () => {
    const html = renderToStaticMarkup(<ShopsSection game={game} save={save} />);
    expect(html).toContain("wardrobe (1)");
    expect(html).toContain("tree (1)");
    expect(html).toContain("Find an item");
    expect(html).toContain("Unavailable");
    expect(html).toContain("On sale");
  });

  it("shows the change history with its reasons", () => {
    const html = renderToStaticMarkup(<GameHistory game={game} />);
    expect(html).toContain("Festive night");
    expect(html).toContain("Automatic → ");
    expect(html).toContain("Find a change");
  });
});
