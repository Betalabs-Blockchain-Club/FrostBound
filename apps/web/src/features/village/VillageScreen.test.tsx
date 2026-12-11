import { renderToStaticMarkup } from "react-dom/server";
import { VILLAGE_MAP_MANIFEST } from "@frostbound/contracts";
import { describe, expect, it, vi } from "vitest";
import type { PlayerSpacesApi } from "../playerSpaces/api.js";
import { VillageScreen } from "./VillageScreen.js";

describe("fixed village screen", () => {
  it("offers a stable hotspot and keyboard-accessible location list per enabled manifest location", () => {
    const api = {
      getVillageState: vi.fn().mockResolvedValue({
        mapVersion: "v1",
        locations: [],
        updatedAt: "2026-12-01T00:00:00.000Z",
      }),
    } satisfies Pick<PlayerSpacesApi, "getVillageState">;
    const markup = renderToStaticMarkup(
      <VillageScreen api={api} onNavigate={vi.fn()} />,
    );

    const enabled = VILLAGE_MAP_MANIFEST.locations.filter(
      (location) => location.enabled,
    );
    for (const location of enabled) {
      expect(markup).toContain(`data-location-id="${location.id}"`);
      expect(markup).toContain(location.label);
    }
    expect(markup).toContain('aria-labelledby="locations-heading"');
    expect(markup).toContain('aria-label="Fixed village map"');
    expect(markup).toContain("Explore the 3D village");
    expect(markup).not.toContain("Build a building");
    expect(markup).not.toContain("Edit terrain");
  });
});
