import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiServer } from "./server.js";

describe("API conventions", () => {
  const server = createApiServer();
  let baseUrl: string;
  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Test server did not bind");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });
  afterAll(
    async () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );

  it("returns a typed health success envelope", async () => {
    const result = await fetch(`${baseUrl}/health`, {
      headers: { "x-request-id": "req_test" },
    });
    expect(result.status).toBe(200);
    expect(result.headers.get("x-request-id")).toBe("req_test");
    expect(await result.json()).toEqual({
      data: { status: "ok" },
      requestId: "req_test",
    });
  });

  it("returns the standard error envelope for unknown routes", async () => {
    const result = await fetch(`${baseUrl}/unknown`, {
      headers: { "x-request-id": "req_test" },
    });
    expect(result.status).toBe(404);
    expect(await result.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Route not found" },
      requestId: "req_test",
    });
  });
});
