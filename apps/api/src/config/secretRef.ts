import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";

export interface ResolveSecretRefOptions {
  /** Allow plain http(s) URLs (for RPC endpoints). Never enable for signer keys. */
  allowUrl?: boolean | undefined;
  env?: NodeJS.ProcessEnv | undefined;
  label?: string | undefined;
}

/**
 * Resolves a secret reference without leaking its value into errors or logs.
 * Supported formats:
 * - `env:VAR_NAME` — read from process environment variable
 * - `file:/path/to/secret` — read trimmed UTF-8 content from a file outside git
 * - `https://...` / `http://...` — only when `allowUrl: true` (e.g. RPC URLs)
 */
export function resolveSecretRef(
  rawRef: string | undefined,
  options: ResolveSecretRefOptions = {},
): string {
  const label = options.label ?? "secret";
  const env = options.env ?? process.env;
  const trimmed = rawRef?.trim() ?? "";

  if (!trimmed) {
    throw new Error(`Missing required secret reference for ${label}`);
  }

  if (trimmed.startsWith("env:")) {
    const varName = trimmed.slice(4).trim();
    if (!/^[A-Z_][A-Z0-9_]*$/.test(varName)) {
      throw new Error(`Invalid env secret reference name for ${label}`);
    }
    const value = env[varName]?.trim() ?? "";
    if (!value) {
      throw new Error(
        `Environment variable referenced by ${label} is unset or empty`,
      );
    }
    return value;
  }

  if (trimmed.startsWith("file:")) {
    const filePath = trimmed.slice(5).trim();
    if (!filePath) {
      throw new Error(`Invalid file secret reference path for ${label}`);
    }
    let content: string;
    try {
      content = readFileSync(filePath, "utf-8").trim();
    } catch {
      throw new Error(`Unable to read secret file referenced by ${label}`);
    }
    if (!content) {
      throw new Error(`Secret file referenced by ${label} is empty`);
    }
    return content;
  }

  if (
    options.allowUrl &&
    (trimmed.startsWith("https://") || trimmed.startsWith("http://"))
  ) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error(`Invalid RPC URL configured for ${label}`);
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error(`Unsupported RPC URL protocol for ${label}`);
    }
    return trimmed;
  }

  throw new Error(
    options.allowUrl
      ? `Unsupported secret reference format for ${label}; expected env:NAME, file:PATH, or http(s) URL`
      : `Unsupported secret reference format for ${label}; expected env:NAME or file:PATH (raw keys are rejected)`,
  );
}

/**
 * Atomically writes UTF-8 content to `filePath` via a sibling temp file + rename
 * so a process crash cannot leave partially written JSON state or checkpoints.
 */
export function writeFileAtomic(filePath: string, contents: string): void {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tempPath, contents, { encoding: "utf-8", flag: "wx" });
    renameSync(tempPath, filePath);
  } catch (error) {
    try {
      rmSync(tempPath, { force: true });
    } catch {
      // Best-effort cleanup
    }
    throw error;
  }
}
