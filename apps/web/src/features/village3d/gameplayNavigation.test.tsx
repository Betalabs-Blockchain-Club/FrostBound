import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ActivitiesApi } from "../activities/api.js";
import type { PlayerSpacesApi } from "../playerSpaces/api.js";
import { VillageGameplayTools } from "./Village3DScreen.js";

describe("3D gameplay navigation", () => {
  const spacesApi = {
    getInventory: vi.fn(),
  } as unknown as PlayerSpacesApi;
  const activitiesApi = {
    listActivities: vi.fn(),
  } as unknown as ActivitiesApi;

  it("shows the account summary and shortcuts to existing game screens", () => {
    const html = renderToStaticMarkup(
      <VillageGameplayTools
        spacesApi={spacesApi}
        activitiesApi={activitiesApi}
        onNavigate={vi.fn()}
        cottageVisitingEnabled={false}
      />,
    );

    expect(html).toContain('aria-label="Your village account"');
    expect(html).toContain("Snowflakes: Loading");
    expect(html).toContain('aria-label="Refresh snowflakes and inventory"');
    expect(html).toContain('aria-label="Village features"');
    for (const label of [
      "Market",
      "Inventory",
      "Diary",
      "Wishing Well",
      "Activities &amp; Quests",
      "Leaderboard &amp; Achievements",
      "Village Tree",
      "Observatory",
    ])
      expect(html).toContain(label);
    expect(html).not.toContain("Visit a public cottage");
    expect(spacesApi.getInventory).not.toHaveBeenCalled();
    expect(activitiesApi.listActivities).not.toHaveBeenCalled();
  });

  it("shows cottage visits only when the existing feature flag is enabled", () => {
    const html = renderToStaticMarkup(
      <VillageGameplayTools
        spacesApi={spacesApi}
        activitiesApi={activitiesApi}
        onNavigate={vi.fn()}
        cottageVisitingEnabled
      />,
    );

    expect(html).toContain("Visit a public cottage");
  });
});
