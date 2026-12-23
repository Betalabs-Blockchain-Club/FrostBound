import { afterEach, describe, expect, it, vi } from "vitest";
import { VILLAGE_LOCATION_IDS } from "../village3d/locations.js";
import { loadOnboarding, saveOnboarding } from "./progress.js";
import { TOPICS, TOUR_STEPS, contextTopics } from "./script.js";

describe("Frosty's script", () => {
  it("only points at real village locations and real topics", () => {
    for (const { target } of [...TOUR_STEPS, ...Object.values(TOPICS)])
      if (target) expect(VILLAGE_LOCATION_IDS).toContain(target);
    for (const topic of Object.values(TOPICS))
      for (const id of topic.followUps ?? []) expect(TOPICS).toHaveProperty(id);
    for (const path of ["/village", "/market", "/diary", "/unknown"])
      for (const id of contextTopics(path)) expect(TOPICS).toHaveProperty(id);
  });
});

describe("onboarding progress", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is remembered per player", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
    expect(loadOnboarding("a")).toBeNull();
    saveOnboarding("a", "skipped");
    expect(loadOnboarding("a")).toBe("skipped");
    expect(loadOnboarding("b")).toBeNull();
  });

  it("survives blocked storage", () => {
    vi.stubGlobal("window", undefined);
    expect(() => saveOnboarding("a", "completed")).not.toThrow();
    expect(loadOnboarding("a")).toBeNull();
  });
});
