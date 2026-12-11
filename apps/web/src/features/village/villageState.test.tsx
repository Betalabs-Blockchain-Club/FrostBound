/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import {
  VILLAGE_STATE_SEED,
  villageStateForTreeStage,
  type VillageState,
} from "@frostbound/contracts";
import { describe, expect, it, vi } from "vitest";
import { VillageView } from "./VillageExperience.js";
import {
  createMockVillageStateApi,
  createVillageStateApi,
  overlaysFor,
} from "./villageState.js";

const noop = () => {};
const render = (state: VillageState | null, selectedId: string | null = null) =>
  renderToStaticMarkup(
    <VillageView
      selectedId={selectedId}
      onSelect={noop}
      onClose={noop}
      onAction={noop}
      villageState={state}
    />,
  );

describe("overlaysFor", () => {
  it("returns nothing before state has loaded", () => {
    expect(overlaysFor(null)).toEqual([]);
  });

  it("draws approved milestone art in the location's box, with bleed", () => {
    const overlays = overlaysFor(villageStateForTreeStage(3));
    expect(overlays.map((o) => o.visualStateId).sort()).toEqual([
      "square_lanterns",
      "tree_stage_3",
    ]);
    const tree = overlays.find((o) => o.locationId === "common_tree")!;
    // Hotspot 44,16,12,28 plus 48px sides / 70px top at 1600x1000.
    expect(tree.style).toEqual({
      left: "41%",
      top: "9%",
      width: "18%",
      height: "35%",
    });
  });

  it("has no overlay for the quiet starting states", () => {
    expect(overlaysFor(villageStateForTreeStage(0))).toEqual([]);
  });

  it("ignores tampered or unapproved visual states", () => {
    const state = structuredClone(VILLAGE_STATE_SEED);
    state.locations = state.locations.map((l) =>
      l.id === "common_tree"
        ? { ...l, visualStateId: "https://evil.example/hack.svg" }
        : l.id === "frozen_lake"
          ? { ...l, visualStateId: "tree_stage_4" }
          : l,
    );
    state.locations = [
      ...state.locations,
      { id: "dragon_lair", enabled: true, visualStateId: "tree_stage_4" },
    ];
    expect(overlaysFor(state)).toEqual([]);
  });
});

describe("village with server state", () => {
  it("renders overlays and lighting under the hotspots, hidden from assistive tech", () => {
    const html = render(villageStateForTreeStage(4));
    expect(html).toContain('class="village-overlays" aria-hidden="true"');
    expect(html).toContain("village-lighting_festival");
    expect(html).toContain('data-visual-state="tree_stage_4"');
    expect(html).toContain('data-visual-state="square_festival"');
    expect(html.indexOf("village-overlays")).toBeLessThan(
      html.indexOf("village-hotspots"),
    );
  });

  it("renders no overlays while state is loading", () => {
    expect(render(null)).not.toContain("village-overlays");
  });

  it("shows the current state in the location panel", () => {
    const html = render(villageStateForTreeStage(3), "common_tree");
    expect(html).toContain("Now: Starlight Canopy");
    expect(render(villageStateForTreeStage(2), "village_square")).toContain(
      "Now: Lanterns strung",
    );
  });

  it("shows no state badge for places without visual states", () => {
    expect(render(villageStateForTreeStage(3), "frozen_lake")).not.toContain(
      "Now:",
    );
  });
});

describe("village state API", () => {
  it("only reads GET /v1/village/state and has no way to write", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ data: VILLAGE_STATE_SEED, requestId: "r" }),
          { status: 200 },
        ),
      );
    const api = createVillageStateApi({ fetcher, baseUrl: "http://api.test" });
    expect(Object.keys(api)).toEqual(["getState"]);
    await expect(api.getState()).resolves.toEqual(VILLAGE_STATE_SEED);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe("http://api.test/v1/village/state");
    expect(init?.method ?? "GET").toBe("GET");
  });

  it("mock follows the stage and bumps its version on change", async () => {
    let stage = 1;
    const api = createMockVillageStateApi(() => stage);
    const first = await api.getState();
    stage = 3;
    const second = await api.getState();
    expect(
      second.locations.find((l) => l.id === "common_tree")?.visualStateId,
    ).toBe("tree_stage_3");
    expect(second.stateVersion).toBe(first.stateVersion + 1);
  });
});

describe("overlay artwork", () => {
  const dir = new URL("../../assets/village/overlays/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".svg"));

  it("exists for every stage that shows art", () => {
    expect(files.sort()).toEqual([
      "square_festival.svg",
      "square_lanterns.svg",
      "tree_stage_1.svg",
      "tree_stage_2.svg",
      "tree_stage_3.svg",
      "tree_stage_4.svg",
    ]);
  });

  it.each(files.map((f) => [f]))("%s is small, titled and safe", (file) => {
    const svg = readFileSync(new URL(file, dir), "utf8");
    expect(svg).toMatch(/<title[^>]*>[^<]+<\/title>/);
    expect(Buffer.byteLength(svg)).toBeLessThan(8 * 1024);
    expect(svg).not.toMatch(/<script|href="http|xlink:href/i);
  });
});
