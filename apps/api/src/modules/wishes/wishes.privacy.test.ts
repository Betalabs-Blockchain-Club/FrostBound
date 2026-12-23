import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";

/**
 * Who can see which wish. The Wishing Well writes and manages a player's own
 * wishes; the public ones are read through /v1/wishes and the Community feed,
 * which are built from the same filtered list.
 */
describe("wish visibility, anonymity and authorization", () => {
  const auth = new InMemorySessionResolver();
  for (const [token, playerId, roles] of [
    ["token_alice", "player_alice", []],
    ["token_bob", "player_bob", []],
    ["token_mod", "player_mod", ["moderator"]],
  ] as const)
    auth.registerSession(token, {
      playerId,
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles,
    });
  auth.registerSession("token_suspended", {
    playerId: "player_gone",
    eligibilityStatus: "eligible",
    accountStatus: "suspended",
    roles: [],
  });
  let now = new Date("2026-12-11T00:00:00.000Z");
  const server = createApiServer({ auth, now: () => now });
  let baseUrl = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Failed to bind test server");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });
  afterAll(
    async () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );

  const call = (path: string, token?: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
    });
  const wish = async (
    token: string,
    content: string,
    visibility: "private" | "public" | "anonymous_public",
  ) => {
    const response = await call("/v1/wishes", token, {
      method: "POST",
      body: JSON.stringify({ content, visibility }),
    });
    now = new Date(now.getTime() + 4000);
    expect(response.status).toBe(201);
  };
  const items = async (path: string, token: string) =>
    (await (await call(path, token)).json()).data.items as Array<
      Record<string, unknown>
    >;

  it("keeps private wishes private and anonymous wishes anonymous everywhere", async () => {
    await wish("token_alice", "ALICE-PRIVATE", "private");
    await wish("token_alice", "ALICE-ANON", "anonymous_public");
    await wish("token_alice", "ALICE-NAMED", "public");

    for (const path of ["/v1/wishes", "/v1/community/feed"]) {
      const raw = JSON.stringify(await items(path, "token_bob"));
      expect(raw, `${path} hides private`).not.toContain("ALICE-PRIVATE");
      expect(raw, `${path} shows public`).toContain("ALICE-ANON");
      const anon = (await items(path, "token_bob")).find(
        (item) => item.content === "ALICE-ANON",
      )!;
      expect(anon, `${path} anonymous has no author`).not.toHaveProperty(
        "author",
      );
      expect(
        JSON.stringify(anon),
        `${path} anonymous leaks no id`,
      ).not.toContain("player_alice");
      // An identity-visible wish keeps the existing, consented behaviour.
      const named = (await items(path, "token_bob")).find(
        (item) => item.content === "ALICE-NAMED",
      )!;
      expect(named.author).toBe("player_alice");
    }
  });

  it("lists only the caller's own wishes under /mine", async () => {
    await wish("token_bob", "BOB-PRIVATE", "private");
    const mine = JSON.stringify(await items("/v1/wishes/mine", "token_bob"));
    expect(mine).toContain("BOB-PRIVATE");
    expect(mine).not.toContain("ALICE-");
    const alices = JSON.stringify(
      await items("/v1/wishes/mine", "token_alice"),
    );
    expect(alices).toContain("ALICE-PRIVATE");
    expect(alices).not.toContain("BOB-PRIVATE");
  });

  it("does not let a moderator read someone's private wish", async () => {
    const raw = JSON.stringify(await items("/v1/wishes", "token_mod"));
    expect(raw).not.toContain("PRIVATE");
    expect(
      JSON.stringify(await items("/v1/wishes/mine", "token_mod")),
    ).not.toContain("PRIVATE");
  });

  it("refuses anonymous callers and suspended players", async () => {
    for (const path of ["/v1/wishes", "/v1/wishes/mine"]) {
      expect((await call(path)).status, `${path} signed out`).toBe(401);
      expect(
        (await call(path, "token_suspended")).status,
        `${path} suspended`,
      ).toBe(403);
    }
    const post = await call("/v1/wishes", undefined, {
      method: "POST",
      body: JSON.stringify({ content: "x", visibility: "public" }),
    });
    expect(post.status).toBe(401);
  });
});
