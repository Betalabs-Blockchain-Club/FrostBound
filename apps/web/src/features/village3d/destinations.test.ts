/** The navigation audit: the map and the guide must cover each other. */
import { describe, expect, it, vi } from "vitest";
import { DESTINATIONS, guideEntries } from "./destinations.js";
import { environmentForFeaturePath } from "./environments.js";
import { navigateToVillageLocation, VILLAGE_LOCATIONS } from "./locations.js";

describe("navigation audit", () => {
  const places = DESTINATIONS.filter((entry) => entry.type === "place");

  it("lists every map location in the guide, and only real ones", () => {
    expect(places.map((entry) => entry.hotspot).sort()).toEqual(
      VILLAGE_LOCATIONS.map((location) => location.id).sort(),
    );
    expect(
      DESTINATIONS.filter((entry) => entry.type === "menu").map((e) => e.id),
    ).toEqual(["moderation", "chain"]);
  });

  it("has no repeated destination, name or address", () => {
    for (const key of ["id", "name", "path"] as const)
      expect(new Set(DESTINATIONS.map((entry) => entry[key])).size, key).toBe(
        DESTINATIONS.length,
      );
  });

  it("goes to the same feature from the map and from the guide", () => {
    for (const entry of places) {
      const navigate = vi.fn();
      navigateToVillageLocation(entry.hotspot!, navigate);
      expect(navigate).toHaveBeenCalledWith(entry.path);
      // Typing or following the address lands at that same place.
      const environment = environmentForFeaturePath(entry.path)!;
      expect(environment, entry.id).not.toBeNull();
      if (environment.kind === "village-location")
        expect(environment.id).toBe(entry.id);
    }
  });

  it("gives each room address its own room", () => {
    const rooms = places
      .map((entry) => environmentForFeaturePath(entry.path)!)
      .filter((environment) => environment.kind === "room")
      .map((environment) => environment.id);
    expect(new Set(rooms).size).toBe(rooms.length);
  });

  it("opens every implemented place for a Level 1 player and keeps staff tools from them", () => {
    const player = guideEntries({ isStaff: false });
    expect(player.map((entry) => entry.id)).not.toContain("moderation");
    expect(
      player
        .map((entry) => entry.hotspot)
        .filter(Boolean)
        .sort(),
    ).toEqual(VILLAGE_LOCATIONS.map((location) => location.id).sort());
    expect(guideEntries({ isStaff: true })).toHaveLength(
      VILLAGE_LOCATIONS.length + 2,
    );
  });

  it("has no coming-soon or feature gate left on any destination", () => {
    for (const entry of DESTINATIONS) {
      expect(entry).not.toHaveProperty("feature");
      expect(entry).not.toHaveProperty("open");
    }
  });
});
