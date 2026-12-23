import { renderToStaticMarkup } from "react-dom/server";
import {
  QUEST_BANK,
  QUEST_LOCALITIES,
  type DailyQuestBoard,
} from "@frostbound/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { createDemoFetch } from "../../demo/backend.js";
import { createDemoStore } from "../../demo/store.js";
import { VILLAGE_LOCATIONS } from "../village3d/locations.js";
import { MiniGame } from "./games.js";
import { localityFor } from "./localities.js";

describe("quest places", () => {
  it("can reach every locality from a village hotspot", () => {
    const reached = new Set(
      VILLAGE_LOCATIONS.map(({ id, path }) => localityFor(id, path)),
    );
    reached.delete(null);
    expect([...reached].sort()).toEqual([...QUEST_LOCALITIES].sort());
  });

  it("gives hotspots without quests none, whatever their page", () => {
    expect(localityFor("neighbour-cottage", "/visit-cottage")).toBeNull();
    expect(localityFor("diary-post", "/diary")).toBeNull();
    expect(localityFor(null, "/kitchen")).toBe("kitchen");
  });

  it("has a playable game behind every quest", () => {
    for (const quest of QUEST_BANK)
      expect(
        renderToStaticMarkup(
          <MiniGame play={quest.play} onSubmit={() => {}} />,
        ),
        quest.id,
      ).toContain("button");
  });
});

describe("demo daily quests", () => {
  let demoFetch: typeof fetch;
  beforeEach(() => {
    const saved = new Map<string, string>();
    demoFetch = createDemoFetch(
      createDemoStore({
        getItem: (key: string) => saved.get(key) ?? null,
        setItem: (key: string, value: string) => void saved.set(key, value),
        removeItem: (key: string) => void saved.delete(key),
      } as Storage),
    );
  });

  const get = async (path: string) =>
    (await (await demoFetch(new URL(path, "http://demo.test"))).json()) as {
      data: DailyQuestBoard;
    };

  it("keeps one locality's quests out of every other", async () => {
    for (const locality of QUEST_LOCALITIES) {
      const { data } = await get(`/v1/quests/daily/${locality}`);
      expect(data.quests).toHaveLength(3);
      expect(data.quests.map((q) => q.id.split(".")[0])).toEqual([
        locality,
        locality,
        locality,
      ]);
      const again = await get(`/v1/quests/daily/${locality}`);
      expect(again.data.quests).toEqual(data.quests);
    }
  });
});
