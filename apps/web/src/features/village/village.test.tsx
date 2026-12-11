import { renderToStaticMarkup } from "react-dom/server";
import { VILLAGE_MAP_MANIFEST } from "@frostbound/contracts";
import { describe, expect, it } from "vitest";
import { actionsFor, LOCATION_ACTIONS } from "./locationActions.js";
import { VillageView } from "./VillageExperience.js";
import { hotspotLabel } from "./VillageScene.js";

const noop = () => {};

function render(selectedId: string | null = null) {
  return renderToStaticMarkup(
    <VillageView
      selectedId={selectedId}
      onSelect={noop}
      onClose={noop}
      onAction={noop}
    />,
  );
}

/** Markup of the element carrying data-location-id inside `scope`. */
function section(html: string, cls: string): string {
  const start = html.indexOf(`class="${cls}`);
  expect(start, cls).toBeGreaterThan(-1);
  return html.slice(start);
}

describe("village hotspots", () => {
  it("renders one button per manifest location, keyed by stable ID", () => {
    const html = render();
    const ids = [
      ...html.matchAll(/<button[^>]*class="village-hotspot[^"]*"[^>]*>/g),
    ].map((m) => /data-location-id="([^"]+)"/.exec(m[0])?.[1]);
    expect(ids).toEqual(VILLAGE_MAP_MANIFEST.locations.map((l) => l.id));
  });

  it("positions hotspots with manifest percentages so they scale with the art", () => {
    const html = render();
    for (const location of VILLAGE_MAP_MANIFEST.locations) {
      const { x, y, width, height } = location.hotspot;
      expect(html).toContain(
        `left:${x}%;top:${y}%;width:${width}%;height:${height}%`,
      );
    }
    expect(html).toContain("aspect-ratio:1600 / 1000");
  });

  it("gives every hotspot an accessible name", () => {
    const html = render();
    // React escapes apostrophes in attributes.
    const escape = (text: string) => text.replaceAll("'", "&#x27;");
    for (const location of VILLAGE_MAP_MANIFEST.locations)
      expect(html).toContain(`aria-label="${escape(hotspotLabel(location))}"`);
  });

  it("offers no way to drag or edit the map", () => {
    const html = render("village_square");
    expect(html).not.toMatch(/draggable="true"|contenteditable/i);
    expect(html).toContain('draggable="false"');
    expect(html).not.toMatch(/<input[^>]*type="range"/);
  });
});

describe("location panel", () => {
  it("is closed until a location is selected", () => {
    expect(render()).not.toContain('class="village-panel ');
  });

  it.each(VILLAGE_MAP_MANIFEST.locations.map((l) => [l.id, l.label] as const))(
    "selecting %s opens its own panel",
    (id, label) => {
      const panel = section(render(id), "village-panel");
      expect(panel).toContain(`data-location-id="${id}"`);
      expect(panel).toContain(`>${label}</h2>`);
    },
  );

  it("shows the location's actions", () => {
    const panel = section(render("christmas_market"), "village-panel");
    expect(panel).toContain("Browse the market");
    expect(panel).toContain("A wallet is only needed if you decide to buy");
  });

  it("marks the selected hotspot and list item as pressed", () => {
    const html = render("wishing_well");
    expect(html).toMatch(
      /data-location-id="wishing_well"[^>]*aria-pressed="true"/,
    );
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
  });

  it("explains disabled places instead of offering actions", () => {
    const panel = section(render("kitchen"), "village-panel");
    expect(panel).toContain("opens later in the event");
    expect(panel).not.toContain("fb-button--primary");
  });

  it("opens on the side away from the selected place", () => {
    // Market sits on the right of the map, Pine Woods on the left.
    expect(render("christmas_market")).toContain(
      'class="village-panel is-left"',
    );
    expect(render("pine_woods")).toContain('class="village-panel is-right"');
  });

  it("ignores unknown IDs", () => {
    expect(render("dragon_lair")).not.toContain('class="village-panel ');
  });
});

describe("location list", () => {
  it("lists every location as a keyboard-reachable button", () => {
    const list = section(render(), "village-list");
    for (const location of VILLAGE_MAP_MANIFEST.locations)
      expect(list).toMatch(
        new RegExp(
          `<button type="button" class="village-list-item[^"]*" data-location-id="${location.id}"`,
        ),
      );
  });
});

describe("location actions", () => {
  it("gives every enabled location at least one action", () => {
    for (const location of VILLAGE_MAP_MANIFEST.locations.filter(
      (l) => l.enabled,
    ))
      expect(actionsFor(location.id).length, location.id).toBeGreaterThan(0);
  });

  it("only configures actions for locations in the manifest", () => {
    const ids = new Set(VILLAGE_MAP_MANIFEST.locations.map((l) => l.id));
    expect(Object.keys(LOCATION_ACTIONS).filter((id) => !ids.has(id))).toEqual(
      [],
    );
  });
});
