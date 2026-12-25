/**
 * Purchase receipts from the environment. Everything is off unless
 * PURCHASE_RECEIPTS_ENABLED is "true". Two accounts exist on chain: the
 * administrator (account 1, MetaMask in the browser, never known to the
 * server) and the automated publisher (account 2, SUBMITTER_ROLE only). The
 * publisher's key is read only from RECEIPT_PUBLISHER_SIGNER_SECRET_REF, and
 * only when PURCHASE_RECEIPT_PUBLISHER_ENABLED is "true".
 */
import { execFileSync } from "node:child_process";
import { accessSync, constants, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isAddress } from "viem";
import type { Pool } from "pg";
import {
  DEFAULT_RECEIPT_CONFIRMATIONS,
  isValidEvmAddress,
} from "@frostbound/contracts";
import {
  createAmoyClient,
  ViemReceiptChain,
  type ReceiptChain,
} from "./chain.js";
import { ReceiptLocks } from "./coordination.js";
import { ReceiptPublishing } from "./publishing.js";
import {
  DEFAULT_PUBLISHER_OPTIONS,
  ReceiptPublisher,
  type PublisherOptions,
  signerFromKey,
} from "./publisher.js";
import {
  createReceiptRecorder,
  type PurchaseReceiptRecorder,
} from "./recorder.js";
import { ReceiptStore } from "./store.js";
import { DEFAULT_TRACKER_OPTIONS, ReceiptTracker } from "./tracker.js";

/** Where the age identity that unlocks the publisher key lives. */
export const DEFAULT_AGE_IDENTITY = join(
  homedir(),
  ".config",
  "frostbound",
  "age-identity.txt",
);

const PREFIX = "The publisher key could not be decrypted";

/**
 * Decrypts an age file with the local identity and returns the plaintext from
 * memory only: age writes to a pipe, nothing touches the disk, and the
 * identity is never read by this process. A failure names only its category
 * (never a path, age's own output or any key material), so the log says what
 * to fix without leaking anything.
 */
export function decryptAgeFile(path: string, identityPath: string): string {
  for (const [what, file] of [
    ["the encrypted key file", path],
    ["the age identity file", identityPath],
  ] as const) {
    try {
      accessSync(file, constants.R_OK);
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
      throw new Error(
        `${PREFIX}: ${what} ${missing ? "does not exist" : "is not readable by this process"}`,
      );
    }
  }
  try {
    return execFileSync("age", ["-d", "-i", identityPath, path], {
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 10_000,
      maxBuffer: 64 * 1024,
      encoding: "utf8",
    }).trim();
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & {
      stderr?: string | Buffer;
      status?: number | null;
    };
    const output = String(failure.stderr ?? "");
    const reason =
      failure.code === "ENOENT"
        ? "the age program is not installed"
        : failure.code === "ETIMEDOUT"
          ? "age timed out"
          : /no identity matched/i.test(output)
            ? "the identity does not match the key file"
            : /header|armor|parse|malformed|unexpected|invalid|truncated/i.test(
                  output,
                )
              ? "the key file or identity is not a valid age file"
              : `age failed (status ${failure.status ?? "unknown"})`;
    throw new Error(`${PREFIX}: ${reason}`);
  }
}

/** `env:NAME`, `file:/path`, `age-file:/path.age` or the value itself. */
export function resolveSecret(
  reference: string | undefined,
  env: NodeJS.ProcessEnv,
  ageIdentity: string = DEFAULT_AGE_IDENTITY,
): string | undefined {
  const value = reference?.trim();
  if (!value) return undefined;
  if (value.startsWith("age-file:"))
    return decryptAgeFile(value.slice("age-file:".length), ageIdentity);
  if (value.startsWith("env:")) return env[value.slice(4)]?.trim();
  if (value.startsWith("file:"))
    return readFileSync(value.slice(5), "utf8").trim();
  return value;
}

export interface ReceiptsSetup {
  /** Present when purchases get a receipt. */
  recorder?: PurchaseReceiptRecorder | undefined;
  /** Present when the chain can be read. */
  chain?: ReceiptChain | undefined;
  /** Present when published transactions are followed. */
  tracker?: ReceiptTracker | undefined;
  /** Present when an administrator may publish. */
  publishing?: ReceiptPublishing | undefined;
  /** Present when receipts are published automatically. */
  publisher?: ReceiptPublisher | undefined;
  /** Account 2's public address, if configured (whether or not its key is loaded). */
  publisherAddress?: string | undefined;
  /** Account 1, the expected administrator, if configured. */
  adminAddress?: string | undefined;
  /** Why the automatic publisher is or is not running. */
  publisherState?: "running" | "switched_off" | "recording_off";
  minConfirmations: number;
  /**
   * Present when RECEIPT_LOCK_DATABASE_URL (a direct, non-pooler URL) is set.
   * The API's loops then take a lock for each pass, so an external one-pass
   * runner and the API never run the same pass at once. Unset: unchanged.
   */
  locks?: ReceiptLocks | undefined;
}

function positive(value: string | undefined, name: string, fallback: bigint) {
  if (!value?.trim()) return fallback;
  if (!/^[1-9]\d*$/.test(value.trim()))
    throw new Error(`${name} must be a positive whole number`);
  return BigInt(value.trim());
}

/** The publisher's ceilings, from the environment, else the safe defaults. */
export function publisherOptions(env: NodeJS.ProcessEnv): PublisherOptions {
  return {
    ...DEFAULT_PUBLISHER_OPTIONS,
    maxFeePerGasWei:
      positive(
        env.PURCHASE_RECEIPT_MAX_FEE_PER_GAS_GWEI,
        "PURCHASE_RECEIPT_MAX_FEE_PER_GAS_GWEI",
        DEFAULT_PUBLISHER_OPTIONS.maxFeePerGasWei / 10n ** 9n,
      ) *
      10n ** 9n,
    maxGasPerTransaction: positive(
      env.PURCHASE_RECEIPT_MAX_GAS,
      "PURCHASE_RECEIPT_MAX_GAS",
      DEFAULT_PUBLISHER_OPTIONS.maxGasPerTransaction,
    ),
    maxTransactionsPerHour: Number(
      positive(
        env.PURCHASE_RECEIPT_MAX_TX_PER_HOUR,
        "PURCHASE_RECEIPT_MAX_TX_PER_HOUR",
        BigInt(DEFAULT_PUBLISHER_OPTIONS.maxTransactionsPerHour),
      ),
    ),
  };
}

export function receiptsFromEnv(
  env: NodeJS.ProcessEnv,
  pool: Pool | undefined,
  /** Overrides the age identity location; tests only. */
  ageIdentity?: string,
): ReceiptsSetup {
  const recording = env.PURCHASE_RECEIPTS_ENABLED === "true";
  const minConfirmations = Number(
    env.PURCHASE_RECEIPT_CONFIRMATIONS || DEFAULT_RECEIPT_CONFIRMATIONS,
  );
  if (!Number.isInteger(minConfirmations) || minConfirmations < 1)
    throw new Error(
      "PURCHASE_RECEIPT_CONFIRMATIONS must be a positive integer",
    );
  const chainId = env.POLYGON_AMOY_CHAIN_ID?.trim();
  if (chainId && chainId !== "80002")
    throw new Error("Only Polygon Amoy (80002) is supported");
  // Read-only Amoy access and the two pinned accounts are configured whether
  // or not purchases are recorded, so the Chain page can check and register a
  // deployment first. Recording, following and publishing stay behind their
  // own switches below.
  const rpcUrls = [
    resolveSecret(env.POLYGON_AMOY_RPC_PRIMARY_SECRET_REF, env),
    resolveSecret(env.POLYGON_AMOY_RPC_FALLBACK_SECRET_REF, env),
  ].filter((url): url is string => Boolean(url));
  const pinned = env.PURCHASE_RECEIPT_CONTRACT_ADDRESS?.trim() ?? "";
  const secret = recording
    ? resolveSecret(env.RECORD_PSEUDONYM_SECRET, env)
    : undefined;
  const missing = recording
    ? [
        !pool && "a database",
        !secret && "RECORD_PSEUDONYM_SECRET",
        pinned &&
          !isValidEvmAddress(pinned) &&
          "a valid PURCHASE_RECEIPT_CONTRACT_ADDRESS",
      ].filter(Boolean)
    : [];
  if (missing.length)
    throw new Error(`Purchase receipts need: ${missing.join(", ")}`);

  const chain = rpcUrls.length
    ? new ViemReceiptChain(createAmoyClient(rpcUrls))
    : undefined;
  // Constructing the store reads nothing; it is used only by the deployment
  // registry here, and by recording, following and publishing when enabled.
  const store = pool ? new ReceiptStore(pool) : undefined;
  let configured: string | undefined;
  const addressText = env.RECEIPT_PUBLISHER_ADDRESS?.trim();
  if (addressText) {
    // Strict: a mixed-case address must have the right checksum.
    if (!isAddress(addressText))
      throw new Error("RECEIPT_PUBLISHER_ADDRESS is not a valid address");
    configured = addressText.toLowerCase();
  }
  let adminAddress: string | undefined;
  const adminText = env.RECEIPT_ADMIN_ADDRESS?.trim();
  if (adminText) {
    if (!isAddress(adminText))
      throw new Error("RECEIPT_ADMIN_ADDRESS is not a valid address");
    adminAddress = adminText.toLowerCase();
  }
  if (adminAddress && configured && adminAddress === configured)
    throw new Error(
      "RECEIPT_ADMIN_ADDRESS and RECEIPT_PUBLISHER_ADDRESS must be different accounts",
    );
  let signer: ReturnType<typeof signerFromKey> | undefined;
  if (recording && env.PURCHASE_RECEIPT_PUBLISHER_ENABLED === "true") {
    const ref = env.RECEIPT_PUBLISHER_SIGNER_SECRET_REF;
    // An encrypted key must be tied to the address it is meant to unlock.
    if (ref?.trim().startsWith("age-file:") && !configured)
      throw new Error(
        "RECEIPT_PUBLISHER_ADDRESS is required with an age-file key",
      );
    // The image has no home directory for its user, so the identity is a
    // Secret File named by RECEIPT_AGE_IDENTITY_FILE; the default is for a laptop.
    const key = resolveSecret(
      ref,
      env,
      ageIdentity ?? (env.RECEIPT_AGE_IDENTITY_FILE?.trim() || undefined),
    );
    if (!chain || !key)
      throw new Error(
        "The automatic publisher needs a read-only Amoy RPC and RECEIPT_PUBLISHER_SIGNER_SECRET_REF",
      );
    signer = signerFromKey(key, rpcUrls);
    // A key for some other account must never be used silently.
    if (configured && signer.address !== configured)
      throw new Error(
        "RECEIPT_PUBLISHER_SIGNER_SECRET_REF is not the key of RECEIPT_PUBLISHER_ADDRESS",
      );
  }
  const publisherAddress = configured ?? signer?.address;
  const publishing = store
    ? new ReceiptPublishing({
        store,
        chain,
        pinnedAddress: pinned,
        minConfirmations,
        publisherAddress,
        adminAddress,
      })
    : undefined;
  if (!recording)
    // No recorder, tracker or publisher: nothing is recorded or sent.
    return {
      minConfirmations,
      chain,
      publishing,
      publisherAddress,
      adminAddress,
      publisherState: "recording_off",
    };
  return {
    minConfirmations,
    chain,
    recorder: createReceiptRecorder(secret!),
    publishing,
    publisherAddress,
    adminAddress,
    publisherState: signer ? "running" : "switched_off",
    locks: env.RECEIPT_LOCK_DATABASE_URL?.trim()
      ? ReceiptLocks.fromUrl(env.RECEIPT_LOCK_DATABASE_URL.trim())
      : undefined,
    publisher:
      signer && chain && publishing
        ? new ReceiptPublisher(
            store!,
            chain,
            publishing,
            signer,
            publisherOptions(env),
          )
        : undefined,
    tracker: chain
      ? new ReceiptTracker(store!, chain, {
          ...DEFAULT_TRACKER_OPTIONS,
          minConfirmations,
        })
      : undefined,
  };
}

/** What a tracker-only run needs and builds: nothing that can sign or send. */
export interface TrackerSetup {
  tracker: ReceiptTracker;
  store: ReceiptStore;
  locks: ReceiptLocks;
  minConfirmations: number;
}

/**
 * Configuration for tracking only (the scheduled runner's `--tracker` mode).
 * Tracking follows transactions that are already in the database and only
 * READS the chain, so it needs: the receipts switch, a database, a read-only
 * Amoy RPC, and the direct lock URL. It does NOT need, read or validate
 * RECORD_PSEUDONYM_SECRET (nothing is pseudonymised), the contract address, or
 * any publisher setting, and it never builds a publisher or a signer even if
 * those are present in the environment. Anything it does need that is missing
 * or invalid throws: it fails closed.
 */
export function trackerFromEnv(
  env: NodeJS.ProcessEnv,
  pool: Pool | undefined,
): TrackerSetup {
  if (env.PURCHASE_RECEIPTS_ENABLED !== "true")
    throw new Error("PURCHASE_RECEIPTS_ENABLED must be true to track receipts");
  if (!pool) throw new Error("Tracking receipts needs a database");
  const minConfirmations = Number(
    env.PURCHASE_RECEIPT_CONFIRMATIONS || DEFAULT_RECEIPT_CONFIRMATIONS,
  );
  if (!Number.isInteger(minConfirmations) || minConfirmations < 1)
    throw new Error(
      "PURCHASE_RECEIPT_CONFIRMATIONS must be a positive integer",
    );
  const chainId = env.POLYGON_AMOY_CHAIN_ID?.trim();
  if (chainId && chainId !== "80002")
    throw new Error("Only Polygon Amoy (80002) is supported");
  const rpcUrls = [
    resolveSecret(env.POLYGON_AMOY_RPC_PRIMARY_SECRET_REF, env),
    resolveSecret(env.POLYGON_AMOY_RPC_FALLBACK_SECRET_REF, env),
  ].filter((url): url is string => Boolean(url));
  if (!rpcUrls.length)
    throw new Error(
      "Tracking receipts needs POLYGON_AMOY_RPC_PRIMARY_SECRET_REF (a read-only Amoy RPC)",
    );
  for (const url of rpcUrls)
    if (!/^https?:\/\//.test(url) || !URL.canParse(url))
      throw new Error(
        "The Amoy RPC reference does not resolve to an http(s) URL",
      );
  const lockUrl = env.RECEIPT_LOCK_DATABASE_URL?.trim();
  if (!lockUrl)
    throw new Error(
      "Tracking receipts needs RECEIPT_LOCK_DATABASE_URL (the direct, non-pooler database URL)",
    );
  const store = new ReceiptStore(pool);
  return {
    store,
    minConfirmations,
    locks: ReceiptLocks.fromUrl(lockUrl),
    tracker: new ReceiptTracker(
      store,
      new ViemReceiptChain(createAmoyClient(rpcUrls)),
      {
        ...DEFAULT_TRACKER_OPTIONS,
        minConfirmations,
      },
    ),
  };
}
