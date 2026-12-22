/**
 * One-pass receipt runner: one bounded publisher/tracker cycle, then exit.
 * It starts no timers that outlive the cycle and reuses ReceiptPublisher and
 * ReceiptTracker unchanged. See docs/production/RENDER_FREE_RECEIPT_ARCHITECTURE.md.
 *
 *   node --import tsx src/jobs/receipts.ts [--publisher|--tracker]
 *        [--max-seconds 240] [--follow-seconds 60]
 *
 * Environment: the same receipt settings as the API (PURCHASE_RECEIPTS_ENABLED,
 * POLYGON_AMOY_RPC_*, ...), DATABASE_URL_POOLED for data, and
 * RECEIPT_LOCK_DATABASE_URL (direct, non-pooler) for the cross-process lock.
 * Publishing also needs the publisher key settings; without them the default
 * run only tracks. Nothing is read from .env here; pass variables yourself.
 *
 * Exit codes: 0 ran (or another process held the lock, or the cycle was
 * deferred by a fee/hourly limit); 1 a genuine failure or timeout; 2 bad usage
 * or configuration; 130/143 interrupted.
 */
import { pathToFileURL } from "node:url";
import { createRuntimePool } from "../db/pool.js";
import type { ReceiptLocks } from "../modules/receipts/coordination.js";
import { DEFAULT_LOCK_OPTIONS } from "../modules/receipts/coordination.js";
import { receiptsFromEnv, trackerFromEnv } from "../modules/receipts/config.js";
import { describeError } from "../modules/receipts/tracker.js";
import type { ReceiptPublisher } from "../modules/receipts/publisher.js";
import type { ReceiptStore } from "../modules/receipts/store.js";
import { ReceiptStore as Store } from "../modules/receipts/store.js";
import type { ReceiptTracker } from "../modules/receipts/tracker.js";

/** A cycle must end well inside the lock lease (two thirds of it, at most). */
export const MAX_RUN_MS = (DEFAULT_LOCK_OPTIONS.maxHoldMs * 2) / 3;

export type Mode = "both" | "publisher" | "tracker";
export type PhaseOutcome =
  "ran" | "busy" | "idle" | "absent" | "deferred" | "error" | "skipped";

export interface CycleOptions {
  mode: Mode;
  /** Wall-clock budget for the whole cycle. */
  maxMs: number;
  /** After publishing, keep tracking this long while receipts are confirming. */
  followMs: number;
  followIntervalMs: number;
}

export interface CycleDeps {
  locks: ReceiptLocks;
  store: Pick<ReceiptStore, "counts" | "hasTrackable">;
  publisher?: Pick<ReceiptPublisher, "run" | "status"> | undefined;
  tracker?: Pick<ReceiptTracker, "run"> | undefined;
  log: (line: string) => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Aborted by SIGTERM/SIGINT. */
  signal?: AbortSignal;
}

export interface CycleResult {
  exitCode: 0 | 1 | 2;
  publisher: PhaseOutcome;
  tracker: PhaseOutcome;
  trackerPasses: number;
  timedOut: boolean;
}

export const DEFAULT_CYCLE: CycleOptions = {
  mode: "both",
  maxMs: 240_000,
  followMs: 60_000,
  followIntervalMs: 10_000,
};

/** Conditions that mean "wait for a better moment", not "something is broken". */
const DEFERRED = /^(Fee per gas|Hourly limit)/;

export async function runReceiptCycle(
  deps: CycleDeps,
  options: CycleOptions = DEFAULT_CYCLE,
): Promise<CycleResult> {
  const now = deps.now ?? Date.now;
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const started = now();
  const timeout = new AbortController();
  const result: CycleResult = {
    exitCode: 0,
    publisher: "skipped",
    tracker: "skipped",
    trackerPasses: 0,
    timedOut: false,
  };
  const left = () => options.maxMs - (now() - started);
  const stopped = () => timeout.signal.aborted || deps.signal?.aborted === true;
  const fail = () => {
    result.exitCode = 1;
  };

  const publish = async () => {
    if (options.mode === "tracker") return;
    if (!deps.publisher) {
      result.publisher = "absent";
      deps.log(
        "[receipt-runner] publisher: not configured (no signing key); tracking only",
      );
      if (options.mode === "publisher") {
        deps.log("[receipt-runner] --publisher was requested: failing");
        fail();
      }
      return;
    }
    const outcome = await deps.locks.runExclusive("publisher", async () => {
      await deps.publisher!.run();
      return deps.publisher!.status().lastError;
    });
    if (!outcome.ran) {
      result.publisher = "busy";
      deps.log(
        "[receipt-runner] publisher: another process holds the lock; skipped",
      );
      return;
    }
    const error = outcome.value;
    if (!error) {
      result.publisher = "ran";
      deps.log("[receipt-runner] publisher: pass finished");
    } else if (DEFERRED.test(error)) {
      result.publisher = "deferred";
      deps.log(`[receipt-runner] publisher: deferred (${error})`);
    } else {
      result.publisher = "error";
      deps.log(`[receipt-runner] publisher: failed (${error})`);
      fail();
    }
  };

  const track = async () => {
    if (options.mode === "publisher") return;
    if (!deps.tracker) {
      result.tracker = "absent";
      deps.log("[receipt-runner] tracker: no chain configured");
      fail();
      return;
    }
    const followUntil = now() + options.followMs;
    for (;;) {
      if (stopped()) return;
      const outcome = await deps.locks.runExclusive(
        "tracker",
        async (signal) => {
          // Nothing in flight: no RPC call at all. Checked under the lock so an
          // unreachable lock database still fails visibly.
          if (!(await deps.store.hasTrackable())) return "idle" as const;
          await deps.tracker!.run(
            AbortSignal.any([
              signal,
              timeout.signal,
              ...(deps.signal ? [deps.signal] : []),
            ]),
          );
          return "ran" as const;
        },
      );
      if (!outcome.ran) {
        result.tracker = "busy";
        deps.log(
          "[receipt-runner] tracker: another process holds the lock; skipped",
        );
        return;
      }
      if (outcome.value === "idle") {
        result.tracker = "idle";
        deps.log("[receipt-runner] tracker: nothing to track");
        return;
      }
      result.tracker = "ran";
      result.trackerPasses += 1;
      // Keep following only what this cycle just published.
      if (options.mode === "tracker" || result.publisher !== "ran") return;
      const open = (await deps.store.counts()).confirming ?? 0;
      if (open === 0 || now() + options.followIntervalMs > followUntil) return;
      if (left() < options.followIntervalMs) return;
      await sleep(options.followIntervalMs);
    }
  };

  const body = (async () => {
    try {
      await publish();
      if (!stopped()) await track();
    } catch (error) {
      deps.log(`[receipt-runner] failed: ${describeError(error)}`);
      if (result.tracker === "skipped") result.tracker = "error";
      fail();
    }
  })();

  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<"timeout">((done) => {
    timer = setTimeout(() => done("timeout"), Math.max(options.maxMs, 0));
  });
  const winner = await Promise.race([body.then(() => "done" as const), limit]);
  if (timer) clearTimeout(timer);
  if (winner === "timeout") {
    result.timedOut = true;
    timeout.abort();
    deps.log(
      `[receipt-runner] timed out after ${Math.round(options.maxMs / 1000)}s; stopping (an unfinished transaction is settled by the next run)`,
    );
    fail();
    await deps.locks.close();
  }
  if (deps.signal?.aborted) fail();
  deps.log(
    `[receipt-runner] done: publisher=${result.publisher} tracker=${result.tracker} passes=${result.trackerPasses} exit=${result.exitCode}`,
  );
  return result;
}

function parseArgs(argv: string[]): CycleOptions | string {
  const options = { ...DEFAULT_CYCLE };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const number = () => {
      const value = Number(argv[(i += 1)]);
      return Number.isFinite(value) && value >= 0 ? value : NaN;
    };
    if (arg === "--publisher") options.mode = "publisher";
    else if (arg === "--tracker") options.mode = "tracker";
    else if (arg === "--max-seconds") options.maxMs = number() * 1000;
    else if (arg === "--follow-seconds") options.followMs = number() * 1000;
    else return `Unknown argument ${arg}`;
  }
  if (options.maxMs > MAX_RUN_MS)
    return `--max-seconds must not exceed ${MAX_RUN_MS / 1000}: a lock lease is abandoned after ${DEFAULT_LOCK_OPTIONS.maxHoldMs / 1000}s, and a pass must always finish well inside it`;
  if (!(options.maxMs > 0) || Number.isNaN(options.followMs))
    return "--max-seconds must be a positive number";
  return options;
}

export async function main(
  argv = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  const log = (line: string) => console.log(line);
  const options = parseArgs(argv);
  if (typeof options === "string") {
    console.error(options);
    return 2;
  }
  if (!env.RECEIPT_LOCK_DATABASE_URL) {
    console.error(
      "RECEIPT_LOCK_DATABASE_URL (the direct, non-pooler database URL) is required: the runner never runs without the cross-process lock",
    );
    return 2;
  }
  let pool: ReturnType<typeof createRuntimePool> | undefined;
  let locks: ReceiptLocks | undefined;
  const interrupt = new AbortController();
  const onSignal = (code: number) => () => {
    interrupt.abort();
    process.exitCode = code;
  };
  process.once("SIGTERM", onSignal(143));
  process.once("SIGINT", onSignal(130));
  try {
    pool = createRuntimePool(env.DATABASE_URL_POOLED);
    let parts: {
      store: ReceiptStore;
      publisher: ReceiptPublisher | undefined;
      tracker: ReceiptTracker | undefined;
    };
    if (options.mode === "tracker") {
      // Tracking only: no publisher, signer or pseudonym secret is even
      // looked at, whatever else is in the environment.
      const setup = trackerFromEnv(env, pool);
      locks = setup.locks;
      parts = {
        store: setup.store,
        publisher: undefined,
        tracker: setup.tracker,
      };
    } else {
      const setup = receiptsFromEnv(env, pool);
      if (!setup.recorder) {
        console.error("PURCHASE_RECEIPTS_ENABLED is not true: nothing to run");
        return 2;
      }
      locks = setup.locks;
      if (!locks) return 2;
      parts = {
        store: new Store(pool),
        publisher: setup.publisher,
        tracker: setup.tracker,
      };
    }
    const result = await runReceiptCycle(
      { locks, ...parts, log, signal: interrupt.signal },
      options,
    );
    return (process.exitCode as number | undefined) ?? result.exitCode;
  } catch (error) {
    console.error(
      `Receipt runner configuration failed: ${describeError(error)}`,
    );
    return 2;
  } finally {
    await locks?.close().catch(() => undefined);
    await pool?.end().catch(() => undefined);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  void main().then((code) => process.exit(code));
