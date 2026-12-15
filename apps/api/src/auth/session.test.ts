import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiServer, type ApiServerDeps } from "../server.js";
import { createEligibilityPolicy } from "./eligibility.js";
import { createTestIssuer, TEST_PROJECT_ID } from "./test-helpers.js";
import { createFirebaseTokenVerifier } from "./tokens.js";

const ALLOWLISTED = "snow@college.edu";
const SECRET_PARTICIPANT = "hidden.participant@college.edu";

async function listen(options: ApiServerDeps) {
  const server = createApiServer(options);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Test server did not bind");
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

function close(server: Server) {
  return new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

describe("GET /v1/auth/session", () => {
  let server: Server;
  let baseUrl: string;
  let mint: Awaited<ReturnType<typeof createTestIssuer>>["mint"];

  beforeAll(async () => {
    const issuer = await createTestIssuer();
    mint = issuer.mint;
    ({ server, baseUrl } = await listen({
      playerAuth: {
        verifier: createFirebaseTokenVerifier({
          projectId: TEST_PROJECT_ID,
          verifyIdToken: issuer.verifyIdToken,
        }),
        eligibility: createEligibilityPolicy({
          allowedDomains: ["college.edu"],
          allowlist: [ALLOWLISTED, SECRET_PARTICIPANT],
        }),
      },
    }));
  });
  afterAll(() => close(server));

  async function session(authorization?: string) {
    const headers: Record<string, string> = { "x-request-id": "req_test" };
    if (authorization) headers.authorization = authorization;
    const response = await fetch(`${baseUrl}/v1/auth/session`, { headers });
    const text = await response.text();
    return { status: response.status, response, text, body: JSON.parse(text) };
  }

  it("accepts an eligible, verified participant without any wallet", async () => {
    const result = await session(`Bearer ${await mint()}`);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      data: { authenticated: true, eligibilityStatus: "eligible" },
      requestId: "req_test",
    });
    expect(result.response.headers.get("cache-control")).toBe("no-store");
  });

  it("never returns private identity or allowlist data", async () => {
    for (const email of [ALLOWLISTED, "intruder@college.edu", "x@gmail.com"]) {
      const { text } = await session(`Bearer ${await mint({ email })}`);
      expect(text).not.toContain(SECRET_PARTICIPANT);
      expect(text).not.toContain("uid_snow");
      expect(text).not.toContain("@");
    }
  });

  it.each([
    ["missing header", undefined],
    ["wrong scheme", "Basic abc"],
    ["empty bearer", "Bearer "],
    ["garbage token", "Bearer not.a.jwt"],
  ])("rejects %s as unauthenticated", async (_label, header) => {
    const result = await session(header);
    expect(result.status).toBe(401);
    expect(result.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects expired sessions", async () => {
    const past = Math.floor(Date.now() / 1000) - 600;
    const result = await session(
      `Bearer ${await mint({}, { expiresAt: past })}`,
    );
    expect(result.status).toBe(401);
    expect(result.body.error.code).toBe("SESSION_EXPIRED");
  });

  it("rejects unverified college emails", async () => {
    const result = await session(
      `Bearer ${await mint({ email_verified: false })}`,
    );
    expect(result.status).toBe(403);
    expect(result.body.error.code).toBe("EMAIL_NOT_VERIFIED");
  });

  it("gives the same answer for wrong domain and missing allowlist entry", async () => {
    const offList = await session(
      `Bearer ${await mint({ email: "intruder@college.edu" })}`,
    );
    const offDomain = await session(
      `Bearer ${await mint({ email: "x@gmail.com" })}`,
    );
    expect(offList.status).toBe(403);
    expect(offList.body.error).toEqual(offDomain.body.error);
    expect(offList.body.error.code).toBe("NOT_ELIGIBLE");
  });
});

describe("GET /v1/auth/session without auth configured", () => {
  it("returns 503 instead of letting anyone in", async () => {
    const { server, baseUrl } = await listen({});
    try {
      const response = await fetch(`${baseUrl}/v1/auth/session`, {
        headers: { authorization: "Bearer anything" },
      });
      expect(response.status).toBe(503);
      expect((await response.json()).error.code).toBe("AUTH_NOT_CONFIGURED");
    } finally {
      await close(server);
    }
  });
});
