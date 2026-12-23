import { describe, expect, it, vi } from "vitest";
import { createPlayerApi } from "./playerApi.js";

const ok = (data: unknown) =>
  new Response(JSON.stringify({ data, requestId: "r1" }), { status: 200 });
const fail = (status: number, code: string) =>
  new Response(
    JSON.stringify({ error: { code, message: "no" }, requestId: "r1" }),
    { status },
  );

describe("the player API client", () => {
  it("sends the current Firebase ID token as a Bearer header on /v1/me", async () => {
    const fetcher = vi.fn(async () => ok({ player: {} }));
    const api = createPlayerApi({
      getToken: async () => "token-1",
      fetcher: fetcher as never,
      baseUrl: "http://api.test",
    });
    await api.getMe();
    const [url, init] = fetcher.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe("http://api.test/v1/me");
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer token-1",
    );
  });

  it("asks for a fresh token once when the first is expired, and uses it", async () => {
    const tokens: boolean[] = [];
    const sent: (string | null)[] = [];
    const fetcher = vi.fn(async (_u: unknown, init?: RequestInit) => {
      sent.push(new Headers(init?.headers).get("authorization"));
      return sent.length === 1
        ? fail(401, "SESSION_EXPIRED")
        : ok({ player: {} });
    });
    const api = createPlayerApi({
      getToken: async (force) => {
        tokens.push(force);
        return force ? "fresh" : "stale";
      },
      fetcher: fetcher as never,
      baseUrl: "http://api.test",
    });
    await api.getMe();
    expect(tokens).toEqual([false, true]);
    expect(sent).toEqual(["Bearer stale", "Bearer fresh"]);
  });

  it("does not retry in a loop when the fresh token is refused too", async () => {
    const fetcher = vi.fn(async () => fail(401, "SESSION_EXPIRED"));
    const api = createPlayerApi({
      getToken: async () => "t",
      fetcher: fetcher as never,
      baseUrl: "http://api.test",
    });
    await expect(api.getMe()).rejects.toMatchObject({
      code: "SESSION_EXPIRED",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("does not retry a plain UNAUTHENTICATED answer", async () => {
    const fetcher = vi.fn(async () => fail(401, "UNAUTHENTICATED"));
    const api = createPlayerApi({
      getToken: async () => "t",
      fetcher: fetcher as never,
      baseUrl: "http://api.test",
    });
    await expect(api.getMe()).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
