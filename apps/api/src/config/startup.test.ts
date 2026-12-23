import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const main = fileURLToPath(new URL("../main.ts", import.meta.url));

/** Starts the real entry point with only the given variables, never ours. */
function start(env: Record<string, string>) {
  return spawnSync(process.execPath, ["--import", "tsx", main], {
    env: { PATH: process.env.PATH ?? "", ...env },
    encoding: "utf8",
    timeout: 30_000,
  });
}

describe("the server entry point in production", () => {
  it("exits with an error naming what is missing, and prints no value", () => {
    const run = start({
      NODE_ENV: "production",
      ALLOW_DEV_AUTH: "true",
      APP_ORIGIN: "http://insecure-value-xyz.example.org",
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("Unsafe production configuration");
    for (const name of [
      "ALLOW_DEV_AUTH",
      "APP_ORIGIN",
      "TRUST_PROXY_HOPS",
      "REDIS_URL",
    ])
      expect(run.stderr).toContain(name);
    expect(run.stderr).not.toContain("insecure-value-xyz");
    // It stopped before opening a database connection or a port.
    expect(run.stdout).not.toContain("listening");
  });
});
