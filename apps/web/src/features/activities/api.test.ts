import { describe, expect, it, vi } from "vitest";
import { createActivitiesApi } from "./api.js";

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
});
