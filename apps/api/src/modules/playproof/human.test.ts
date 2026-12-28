/** The human check (Cloudflare Turnstile) in front of reward tickets. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createInMemoryPlayerRepository } from "../../players/repository.js";
import { createApiServer } from "../../server.js";
import { ActivityService } from "../activities/service.js";
import { PlayProofService } from "./service.js";
import { turnstileCheck } from "./turnstile.js";

const auth = new InMemorySessionResolver();
auth.registerSession("token_alice", {
  playerId: "player_alice",
  eligibilityStatus: "eligible",
  accountStatus: "active",
  roles: [],
});
const players = createInMemoryPlayerRepository(() => "player_alice");
const asked: string[] = [];
const server = createApiServer({
  auth,
  players,
  activities: new ActivityService(),
  playProof: new PlayProofService({ secret: "h", minSeconds: { activity: 0 } }),
  humanCheck: {
    verify: async (token) => {
      asked.push(token);
      return token === "good-token";
    },
  },
});
let base = "";
beforeAll(async () => {
  await players.getOrCreate(
    { authUid: "alice", collegeEmail: "alice@college.test" },
    "2026-12-01T00:00:00.000Z",
  );
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const start = async (headers: Record<string, string> = {}) => {
  const response = await fetch(`${base}/v1/play/start`, {
    method: "POST",
    headers: {
      authorization: "Bearer token_alice",
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify({ kind: "activity", id: "act_a" }),
  });
  const json = (await response.json()) as { error?: { code: string } };
  return { status: response.status, code: json.error?.code };
};

describe("human check before a ticket", () => {
  it("asks for proof, refuses a bad token, accepts a good one, then remembers", async () => {
    expect(await start()).toEqual({
      status: 403,
      code: "HUMAN_CHECK_REQUIRED",
    });
    expect(await start({ "x-human-token": "forged" })).toEqual({
      status: 403,
      code: "HUMAN_CHECK_REQUIRED",
    });
    expect((await start({ "x-human-token": "good-token" })).status).toBe(200);
    // Passed once: the next card in the same sitting needs no new token.
    const calls = asked.length;
    expect((await start()).status).toBe(200);
    expect(asked.length).toBe(calls);
  });
});

describe("the Turnstile call", () => {
  const reply = (body: unknown, ok = true) =>
    (async () =>
      new Response(JSON.stringify(body), {
        status: ok ? 200 : 500,
      })) as typeof fetch;

  it("accepts only a success from Cloudflare", async () => {
    expect(
      await turnstileCheck("s", reply({ success: true })).verify("t"),
    ).toBe(true);
    expect(
      await turnstileCheck("s", reply({ success: false })).verify("t"),
    ).toBe(false);
    expect(await turnstileCheck("s", reply({}, false)).verify("t")).toBe(false);
  });

  it("treats a network fault as not verified, and never sends the secret to anyone else", async () => {
    const failing = (async () => {
      throw new Error("down");
    }) as typeof fetch;
    expect(await turnstileCheck("s", failing).verify("t")).toBe(false);
    let url = "";
    let body = "";
    const spy = (async (target: string | URL | Request, init?: RequestInit) => {
      url = String(target);
      body = String(init?.body);
      return new Response(JSON.stringify({ success: true }));
    }) as typeof fetch;
    await turnstileCheck("the-secret", spy).verify("tok");
    expect(url).toBe(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    );
    expect(body).toContain("secret=the-secret");
    expect(body).toContain("response=tok");
  });
});
