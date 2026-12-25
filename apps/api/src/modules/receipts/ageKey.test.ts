import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { receiptsFromEnv } from "./config.js";

// Hardhat's published development key: worthless, never a real one.
const DEV_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const DEV_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const OTHER_ADDRESS = "0x521345A470064991f6f028fb6De413f5f81C5094";

let dir = "";
let identity = "";
let wrongIdentity = "";

const keygen = (file: string) => {
  execFileSync("age-keygen", ["-o", file], { stdio: "ignore" });
  const text = readFileSync(file, "utf8");
  return /public key: (age1\S+)/.exec(text)![1]!;
};
/** Encrypts `plaintext` for `recipient` through a pipe: no plaintext file. */
const encrypt = (plaintext: string, recipient: string, out: string) =>
  execFileSync("age", ["-r", recipient, "-o", out], { input: plaintext });

const base = {
  PURCHASE_RECEIPTS_ENABLED: "true",
  RECORD_PSEUDONYM_SECRET: "test-only-secret-0123456789abcdef",
  POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "http://127.0.0.1:1",
  PURCHASE_RECEIPT_PUBLISHER_ENABLED: "true",
};

describe("age-encrypted publisher key", () => {
  let recipient = "";
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "frostbound-age-"));
    identity = join(dir, "identity.txt");
    wrongIdentity = join(dir, "wrong.txt");
    recipient = keygen(identity);
    keygen(wrongIdentity);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const env = (file: string, address: string | null = DEV_ADDRESS) => ({
    ...base,
    RECEIPT_PUBLISHER_SIGNER_SECRET_REF: `age-file:${file}`,
    ...(address ? { RECEIPT_PUBLISHER_ADDRESS: address } : {}),
  });

  it("decrypts with the identity and accepts the matching address", () => {
    const file = join(dir, "ok.key.age");
    encrypt(`${DEV_KEY}\n`, recipient, file);
    const setup = receiptsFromEnv(env(file), {} as never, identity);
    expect(setup.publisher?.address).toBe(DEV_ADDRESS.toLowerCase());
    // Nothing the process can show carries the key.
    expect(JSON.stringify(setup.publisher?.status())).not.toContain(
      DEV_KEY.slice(2),
    );
    // Only ciphertext ever existed on disk.
    for (const name of readdirSync(dir))
      expect(readFileSync(join(dir, name), "utf8")).not.toContain(
        DEV_KEY.slice(2),
      );
  });

  it("accepts a wallet's key without the 0x prefix, with or without a newline", () => {
    for (const [name, text] of [
      ["bare", DEV_KEY.slice(2)],
      ["bare-newline", `${DEV_KEY.slice(2)}\n`],
      ["bare-crlf", `${DEV_KEY.slice(2)}\r\n`],
      ["prefixed-spaces", `  ${DEV_KEY}  \n`],
    ] as const) {
      const file = join(dir, `${name}.key.age`);
      encrypt(text, recipient, file);
      const setup = receiptsFromEnv(env(file), {} as never, identity);
      expect(setup.publisher?.address, name).toBe(DEV_ADDRESS.toLowerCase());
    }
  });

  it("still refuses a key of the wrong length or with other characters", () => {
    for (const [name, text] of [
      ["short", DEV_KEY.slice(2, 60)],
      ["long", `${DEV_KEY.slice(2)}ab`],
      ["not-hex", `${"zz".repeat(32)}`],
      ["two-prefixes", `0x${DEV_KEY}`],
    ] as const) {
      const file = join(dir, `${name}.bad.age`);
      encrypt(text, recipient, file);
      let message = "";
      try {
        receiptsFromEnv(env(file), {} as never, identity);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message, name).toMatch(/0x followed by 64 hex/);
      expect(message).not.toContain(text.slice(0, 12));
    }
  });

  it("stays off, and never touches the file, unless switched on", () => {
    const setup = receiptsFromEnv(
      {
        ...env(join(dir, "missing.age")),
        PURCHASE_RECEIPT_PUBLISHER_ENABLED: "false",
      },
      {} as never,
      identity,
    );
    expect(setup.publisher).toBeUndefined();
  });

  it("fails safely with the wrong identity, saying nothing of the key", () => {
    const file = join(dir, "locked.key.age");
    encrypt(DEV_KEY, recipient, file);
    let message = "";
    try {
      receiptsFromEnv(env(file), {} as never, wrongIdentity);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/could not be decrypted/);
    expect(message).not.toContain(DEV_KEY.slice(2));
    expect(message).not.toContain(wrongIdentity);
  });

  it("fails safely for a missing file or identity", () => {
    expect(() =>
      receiptsFromEnv(env(join(dir, "nope.age")), {} as never, identity),
    ).toThrow(/could not be decrypted/);
    const file = join(dir, "x.key.age");
    encrypt(DEV_KEY, recipient, file);
    expect(() =>
      receiptsFromEnv(env(file), {} as never, join(dir, "no-identity.txt")),
    ).toThrow(/could not be decrypted/);
  });

  it("says which part is wrong, without paths, output or key material", () => {
    const message = (file: string, id: string) => {
      try {
        receiptsFromEnv(env(file), {} as never, id);
      } catch (error) {
        return (error as Error).message;
      }
      return "";
    };
    const good = join(dir, "reason.key.age");
    encrypt(DEV_KEY, recipient, good);
    expect(message(join(dir, "none.age"), identity)).toMatch(
      /encrypted key file does not exist/,
    );
    expect(message(good, join(dir, "none.txt"))).toMatch(
      /identity file does not exist/,
    );
    expect(message(good, wrongIdentity)).toMatch(/identity does not match/);
    const junk = join(dir, "junk.age");
    writeFileSync(junk, "not an age file at all\n");
    expect(message(junk, identity)).toMatch(/not a valid age file/);
    const locked = join(dir, "locked-reason.age");
    encrypt(DEV_KEY, recipient, locked);
    chmodSync(locked, 0o000);
    // A superuser can read anything, so this case only holds for other users.
    if (process.getuid?.() !== 0)
      expect(message(locked, identity)).toMatch(/not readable/);
    chmodSync(locked, 0o600);
    for (const text of [
      message(junk, identity),
      message(good, wrongIdentity),
    ]) {
      expect(text).not.toContain(dir);
      expect(text).not.toContain(DEV_KEY.slice(2));
    }
  });

  it("refuses a malformed key without echoing it", () => {
    const file = join(dir, "bad.key.age");
    const bad = "0xnot-a-real-key-SECRETVALUE";
    encrypt(bad, recipient, file);
    let message = "";
    try {
      receiptsFromEnv(env(file), {} as never, identity);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/0x followed by 64 hex/);
    expect(message).not.toContain("SECRETVALUE");
  });

  it("refuses a key whose address is not the configured one", () => {
    const file = join(dir, "other.key.age");
    encrypt(DEV_KEY, recipient, file);
    expect(() =>
      receiptsFromEnv(env(file, OTHER_ADDRESS), {} as never, identity),
    ).toThrow(/not the key of RECEIPT_PUBLISHER_ADDRESS/);
  });

  it("requires the address, so an encrypted key is always checked", () => {
    const file = join(dir, "noaddr.key.age");
    encrypt(DEV_KEY, recipient, file);
    expect(() =>
      receiptsFromEnv(env(file, null), {} as never, identity),
    ).toThrow(/RECEIPT_PUBLISHER_ADDRESS is required/);
  });

  it("never writes a file of its own while decrypting", () => {
    const file = join(dir, "clean.key.age");
    encrypt(DEV_KEY, recipient, file);
    const before = readdirSync(dir).sort();
    receiptsFromEnv(env(file), {} as never, identity);
    expect(readdirSync(dir).sort()).toEqual(before);
    writeFileSync(join(dir, ".keep"), "");
  });
});
