import { describe, expect, it, vi } from "vitest";
import { createActivitiesApi } from "./api.js";

describe("activities API client", () => {
  it("sends only the idempotency key, with the auth token", async () => {
    // A fresh response each time: the ticket request reads one first.
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      async () =>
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
    // The first request asks for a ticket; the last one is the claim itself.
    const [url, init] = fetcher.mock.calls.at(-1)!;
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

  it("sends the one-time ticket from opening the card with the claim", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) =>
      String(url).endsWith("/v1/play/start")
        ? new Response(
            JSON.stringify({
              data: { ticket: "ticket-1", minSeconds: 0 },
              requestId: "r",
            }),
            { status: 200 },
          )
        : new Response(JSON.stringify({ data: {}, requestId: "r" }), {
            status: 201,
          }),
    );
    const api = createActivitiesApi({
      getToken: async () => "token-1",
      fetcher,
      baseUrl: "http://api.test",
    });
    await api.openCard?.("snowfall_walk");
    await api.completeActivity("snowfall_walk", "key_abc");
    const [, init] = fetcher.mock.calls.at(-1)!;
    expect(new Headers(init?.headers).get("x-play-ticket")).toBe("ticket-1");
    expect(JSON.parse(String(init?.body))).toEqual({
      idempotencyKey: "key_abc",
    });
  });
});
