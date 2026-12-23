import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { createApiServer } from "./server.js";

async function withServer<T>(
  pool: Pick<Pool, "query">,
  run: (base: string) => Promise<T>,
): Promise<T> {
  const server = createApiServer({ databasePool: pool as Pool });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  try {
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

/** Everything works except the readiness probe, which fails when `down`. */
function fakePool(down: boolean): Pool {
  return {
    query: async (sql: string) => {
      if (down && sql === "SELECT 1")
        throw new Error("host=secret.example refused");
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
}

describe("health endpoints", () => {
  it("liveness does not touch the database", async () => {
    const pool = fakePool(true);
    await withServer(pool, async (base) => {
      expect((await fetch(`${base}/health`)).status).toBe(200);
    });
  });

  it("readiness is 200 when the database answers and 503 when it does not", async () => {
    const up = fakePool(false);
    await withServer(up, async (base) => {
      const ok = await fetch(`${base}/health/ready`);
      expect(ok.status).toBe(200);
      expect((await ok.json()).data).toEqual({ status: "ready" });
    });
    const down = fakePool(true);
    await withServer(down, async (base) => {
      const bad = await fetch(`${base}/health/ready`);
      expect(bad.status).toBe(503);
      const text = await bad.text();
      expect(text).toContain("NOT_READY");
      expect(text).not.toContain("secret.example");
    });
  });
});
