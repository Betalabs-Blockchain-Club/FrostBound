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
        onInventory={vi.fn()}
        onOpen={vi.fn()}
      />,
    );

    expect(html).toContain('aria-label="Your village account"');
    const text = html.replace(/<[^>]+>/g, "");
    expect(text).toContain("Snowflakes: Loading");
    expect(html).toContain('aria-label="Inventory: Loading…"');
    expect(html).not.toContain("Refresh snowflakes");
    expect(html).toMatch(/<button[^>]*aria-label="Inventory: Loading…"/);
    expect(html).toContain('aria-label="Village features"');
    for (const label of [
      "Market",
      "Inventory",
      "Diary",
      "Wishing Well",
      "Leaderboard &amp; Achievements",
      "Village Tree",
      "Observatory",
    ])
      expect(html).toContain(label);
    // Nothing is closed to a new player.
    expect(html).not.toContain("coming soon");
    expect(html).not.toContain("disabled");
    expect(spacesApi.getInventory).not.toHaveBeenCalled();
    expect(activitiesApi.listActivities).not.toHaveBeenCalled();
  });

  it("always lists cottage visits", () => {
    const html = renderToStaticMarkup(
      <VillageGameplayTools
        spacesApi={spacesApi}
        activitiesApi={activitiesApi}
        onNavigate={vi.fn()}
        onOpen={vi.fn()}
        onInventory={vi.fn()}
      />,
    );

    expect(html).toContain("Visit a public cottage");
  });
});
