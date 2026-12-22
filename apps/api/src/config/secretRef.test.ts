import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveSecretRef, writeFileAtomic } from "./secretRef.js";

describe("resolveSecretRef & writeFileAtomic", () => {
  it("resolves env: references and hides values on error", () => {
    expect(
      resolveSecretRef("env:TEST_SECRET", {
        env: { TEST_SECRET: "  value-123  " },
        label: "TEST_REF",
      }),
    ).toBe("value-123");

    expect(() =>
      resolveSecretRef("env:MISSING_SECRET", {
        env: {},
        label: "TEST_REF",
      }),
    ).toThrow(/TEST_REF/);
  });

  it("resolves file: references and rejects raw inline secrets", () => {
    const dir = mkdtempSync(join(tmpdir(), "fb-secret-"));
    try {
      const secretPath = join(dir, "secret.txt");
      writeFileSync(secretPath, "from-file\n", "utf-8");
      expect(
        resolveSecretRef(`file:${secretPath}`, { label: "FILE_REF" }),
      ).toBe("from-file");

      expect(() =>
        resolveSecretRef(`0x${"a".repeat(64)}`, {
          allowUrl: false,
          label: "SIGNER_REF",
        }),
      ).toThrow(/raw keys are rejected/);

      expect(() =>
        resolveSecretRef("https://rpc-amoy.polygon.technology", {
          allowUrl: false,
          label: "SIGNER_REF",
        }),
      ).toThrow(/Unsupported secret reference format/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("allows https URLs when allowUrl is true (for RPC endpoints)", () => {
    expect(
      resolveSecretRef("https://rpc-amoy.polygon.technology", {
        allowUrl: true,
        label: "RPC_REF",
      }),
    ).toBe("https://rpc-amoy.polygon.technology");
  });

  it("writes files atomically via temp file + rename", () => {
    const dir = mkdtempSync(join(tmpdir(), "fb-atomic-"));
    try {
      const target = join(dir, "nested", "state.json");
      writeFileAtomic(target, '{"ok":1}');
      writeFileAtomic(target, '{"ok":2}');
      expect(readFileSync(target, "utf-8")).toBe('{"ok":2}');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
