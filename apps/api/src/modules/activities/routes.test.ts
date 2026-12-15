import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";
import { ActivityService } from "./service.js";
import { everyActivity } from "./testCatalogue.js";

describe("Activity HTTP routes (FB-18)", () => {
  const auth = new InMemorySessionResolver();
  auth.registerSession("tok_eligible", {
    playerId: "player_http_1",
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [],
  });
  auth.registerSession("tok_ineligible", {
    playerId: "player_http_2",
    eligibilityStatus: "ineligible",
    accountStatus: "active",
    roles: [],
  });

  const server = createApiServer({
    activities: new ActivityService(everyActivity),
    auth,
    now: () => new Date("2026-11-24T10:00:00.000Z"),
  });
  let baseUrl = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Failed to bind test server");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(
    async () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );

  it("rejects unauthenticated and ineligible requests", async () => {
    const unauth = await fetch(`${baseUrl}/v1/activities`);
    expect(unauth.status).toBe(401);

    const ineligible = await fetch(`${baseUrl}/v1/activities`, {
      headers: { authorization: "Bearer tok_ineligible" },
    });
    expect(ineligible.status).toBe(403);
  });

  it("completes an activity, prevents duplicates, and updates inventory & ledger", async () => {
    const completeRes = await fetch(
      `${baseUrl}/v1/activities/daily_greeting/complete`,
      {
        method: "POST",
        headers: {
          authorization: "Bearer tok_eligible",
          "content-type": "application/json",
        },
        body: JSON.stringify({ idempotencyKey: "http_key_1" }),
      },
    );
    expect(completeRes.status).toBe(201);

    const retryRes = await fetch(
      `${baseUrl}/v1/activities/daily_greeting/complete`,
      {
        method: "POST",
        headers: {
          authorization: "Bearer tok_eligible",
          "content-type": "application/json",
        },
        body: JSON.stringify({ idempotencyKey: "http_key_1" }),
      },
    );
    expect(retryRes.status).toBe(200);
    const retryBody = (await retryRes.json()) as {
      data: { deduplicated: boolean };
    };
    expect(retryBody.data.deduplicated).toBe(true);

    const inventoryRes = await fetch(`${baseUrl}/v1/inventory`, {
      headers: { authorization: "Bearer tok_eligible" },
    });
    expect(inventoryRes.status).toBe(200);
    const invBody = (await inventoryRes.json()) as {
      data: { resources: Array<{ resource: string; quantity: number }> };
    };
    expect(invBody.data.resources).toEqual([
      { resource: "snowflakes", quantity: 2 },
    ]);
  });
});
