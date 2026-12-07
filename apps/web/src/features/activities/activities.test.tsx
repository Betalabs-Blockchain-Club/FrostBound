import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "../../lib/api.js";
import { ActivitiesPanel } from "./ActivitiesPanel.js";
import {
  createActivitiesApi,
  createMockActivitiesApi,
  type ActivitiesApi,
} from "./api.js";
import { createActivitiesStore } from "./activitiesStore.js";

const mockApi = () => createMockActivitiesApi({ latencyMs: 0 });

async function readyState(api: ActivitiesApi = mockApi()) {
  const store = createActivitiesStore(api);
  await store.load();
  const state = store.getState();
  if (state.status !== "ready") throw new Error("not ready");
  return { store, state };
}

function cardFor(html: string, title: string): string {
  const start = html.indexOf(`>${title}</h3>`);
  expect(start).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf("</article>", start));
}

describe("ActivitiesPanel", () => {
  it("shows available, completed, capped and unavailable states", async () => {
    const { state } = await readyState();
    const html = renderToStaticMarkup(
      <ActivitiesPanel
        list={state.list}
        quests={state.quests}
        onComplete={() => {}}
      />,
    );

    const available = cardFor(html, "Explore the snowy boardwalk");
    expect(available).toContain("Available");
    expect(available).toContain(">Complete<");

    const completed = cardFor(html, "Share a village greeting");
    expect(completed).toContain("Completed");
    expect(completed).not.toContain(">Complete<");

    const capped = cardFor(html, "Gather winter craft supplies");
    expect(capped).toContain("Daily limit reached");
    expect(capped).toContain("2 / 2");
    expect(capped).not.toContain(">Complete<");

    const unavailable = cardFor(html, "Meet Frosty at the square");
    expect(unavailable).toContain("Unavailable");
    expect(unavailable).not.toContain(">Complete<");
  });

  it("labels free resources and separates them from POL", async () => {
    const { state } = await readyState();
    const html = renderToStaticMarkup(
      <ActivitiesPanel
        list={state.list}
        quests={state.quests}
        onComplete={() => {}}
      />,
    );
    expect(html).toContain("Your free resources");
    expect(html).toContain("Free · earned by playing");
    expect(html).toContain("These resources are not POL");
    // No POL amount is ever rendered as a resource balance.
    expect(html).not.toMatch(/\d+(\.\d+)?\s*POL/);
  });

  it("renders quest progress straight from the server", async () => {
    const { state } = await readyState();
    const html = renderToStaticMarkup(
      <ActivitiesPanel
        list={state.list}
        quests={state.quests}
        onComplete={() => {}}
      />,
    );
    const quest = cardFor(html, "Daily Village Warmth");
    expect(quest).toContain('value="1"');
    expect(quest).toContain("1 / 2");
    expect(quest).toContain("In progress");
  });

  it("disables every Complete button while one completion is pending", async () => {
    const { state } = await readyState();
    const html = renderToStaticMarkup(
      <ActivitiesPanel
        list={state.list}
        quests={state.quests}
        completingId="snowfall_walk"
        onComplete={() => {}}
      />,
    );
    expect(cardFor(html, "Explore the snowy boardwalk")).toContain(
      'aria-busy="true"',
    );
    expect(cardFor(html, "Light a pathway lantern")).toMatch(/disabled=""/);
  });
});

describe("activities store", () => {
  it("completes an activity and shows only what the server returned", async () => {
    const { store } = await readyState();
    await store.complete("lantern_lighting");
    const state = store.getState();
    if (state.status !== "ready") throw new Error("not ready");

    expect(state.notice).toMatchObject({
      activityTitle: "Light a pathway lantern",
      pointsAwarded: 15,
      questTitles: ["Daily Village Warmth"],
      deduplicated: false,
    });
    const lantern = state.list.activities.find(
      (a) => a.activity.id === "lantern_lighting",
    );
    expect(lantern?.status).toBe("completed");
    const warmth = state.quests.quests.find(
      (q) => q.quest.id === "quest_daily_warmth",
    );
    expect(warmth?.claimedInWindow).toBe(true);
  });

  it("takes balances and points from the API, never computing them", async () => {
    const real = mockApi();
    // A server that reports values unrelated to the catalogue rewards.
    const api: ActivitiesApi = {
      ...real,
      async listActivities() {
        const list = await real.listActivities();
        return {
          ...list,
          balances: [{ resource: "snowflakes", quantity: 999 }],
          totalContributionPoints: 4242,
        };
      },
    };
    const { store } = await readyState(api);
    await store.complete("snowfall_walk");
    const state = store.getState();
    if (state.status !== "ready") throw new Error("not ready");
    expect(state.list.balances).toEqual([
      { resource: "snowflakes", quantity: 999 },
    ]);
    expect(state.list.totalContributionPoints).toBe(4242);
  });

  it("ignores taps on activities that are not available", async () => {
    const api = mockApi();
    const spy = vi.spyOn(api, "completeActivity");
    const { store } = await readyState(api);
    await store.complete("pinecone_forage");
    await store.complete("village_welcome_tour");
    expect(spy).not.toHaveBeenCalled();
  });

  it("shows the server's error and refreshes the view", async () => {
    const real = mockApi();
    const api: ActivitiesApi = {
      ...real,
      completeActivity: vi.fn(async () => {
        throw new ApiRequestError(
          "Daily cap reached",
          "ACTIVITY_CAPPED",
          "req_1",
        );
      }),
    };
    const listSpy = vi.spyOn(api, "listActivities");
    const { store } = await readyState(api);
    await store.complete("snowfall_walk");
    const state = store.getState();
    if (state.status !== "ready") throw new Error("not ready");
    expect(state.actionError).toBe("Daily cap reached");
    expect(state.completingId).toBeNull();
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it("reports load failures with a retryable error", async () => {
    const api: ActivitiesApi = {
      ...mockApi(),
      listActivities: async () => {
        throw new Error("offline");
      },
    };
    const store = createActivitiesStore(api);
    await store.load();
    expect(store.getState().status).toBe("error");
  });

  it("uses a fresh idempotency key per completion", async () => {
    const api = mockApi();
    const spy = vi.spyOn(api, "completeActivity");
    let n = 0;
    const store = createActivitiesStore(api, () => `key_${++n}`);
    await store.load();
    await store.complete("snowfall_walk");
    await store.complete("lantern_lighting");
    expect(spy.mock.calls.map((call) => call[1])).toEqual(["key_1", "key_2"]);
  });
});

describe("activities API client", () => {
  it("sends only the idempotency key, with the auth token", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: {}, requestId: "r" }), {
        status: 201,
      }),
    );
    const api = createActivitiesApi({
      getToken: async () => "token-1",
      fetcher,
      baseUrl: "http://api.test",
    });
    await api.completeActivity("snowfall_walk", "key_abc");
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe(
      "http://api.test/v1/activities/snowfall_walk/complete",
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      idempotencyKey: "key_abc",
    });
    expect(new Headers(init?.headers).get("authorization")).toBe(
      "Bearer token-1",
    );
  });

  it("mock replays a repeated idempotency key without a second reward", async () => {
    const api = mockApi();
    const first = await api.completeActivity("snowfall_walk", "same_key");
    const second = await api.completeActivity("snowfall_walk", "same_key");
    expect(second.deduplicated).toBe(true);
    expect(second.totalContributionPoints).toBe(first.totalContributionPoints);
  });
});
