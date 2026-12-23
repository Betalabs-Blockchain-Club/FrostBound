import { afterEach, describe, expect, it, vi } from "vitest";
import { createRuntimePool } from "./pool.js";

afterEach(() => vi.restoreAllMocks());

describe("runtime pool", () => {
  it("survives an idle connection being ended by the server", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pool = createRuntimePool("postgres://u:p@127.0.0.1:1/db");
    // The pool re-emits an idle client's error; with no listener this throws.
    expect(() =>
      pool.emit(
        "error",
        Object.assign(new Error("host=secret.example terminating"), {
          code: "57P01",
        }),
      ),
    ).not.toThrow();
    const logged = String(warn.mock.calls[0]?.[0]);
    expect(logged).toContain("57P01");
    expect(logged).not.toContain("secret.example");
    await pool.end();
  });
});
