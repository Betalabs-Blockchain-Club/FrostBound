import { describe, expect, it, vi } from "vitest";
import { ApiRequestError, requestApi } from "./api.js";

describe("web API client", () => {
  it("returns a shared success envelope", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({ data: { status: "ok" }, requestId: "req_1" }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      ),
    );

    await expect(
      requestApi<{ status: string }>(
        "/health",
        {},
        fetcher,
        "http://localhost:3001",
      ),
    ).resolves.toEqual({ data: { status: "ok" }, requestId: "req_1" });
  });

  it("turns the shared API error into a typed client error", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "NOT_FOUND", message: "Route not found" },
          requestId: "req_2",
        }),
        { status: 404 },
      ),
    );

    const missingPromise = requestApi(
      "/missing",
      {},
      fetcher,
      "http://localhost:3001",
    );
    await expect(missingPromise).rejects.toBeInstanceOf(ApiRequestError);
    await expect(missingPromise).rejects.toMatchObject({
      name: "ApiRequestError",
      code: "NOT_FOUND",
      requestId: "req_2",
    });
  });

  it("rejects malformed successful responses", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("{}", { status: 200 }));
    await expect(
      requestApi("/health", {}, fetcher, "http://localhost:3001"),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
});
