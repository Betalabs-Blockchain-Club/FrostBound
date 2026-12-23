import { afterEach, describe, expect, it, vi } from "vitest";
import { createReadiness, type ReadinessTask } from "./readiness.js";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const task = (
  id: string,
  run: () => Promise<void>,
  extra: Partial<ReadinessTask> = {},
): ReadinessTask => ({ id, label: `Task ${id}`, run, ...extra });
const settle = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => vi.useRealTimers());

describe("readiness coordinator", () => {
  it("is ready only when every task has finished, with weighted progress", async () => {
    const a = deferred();
    const b = deferred();
    const r = createReadiness([
      task("a", () => a.promise, { weight: 3 }),
      task("b", () => b.promise, { weight: 1 }),
    ]);
    expect(r.getState().status).toBe("idle");
    r.start();
    expect(r.getState()).toMatchObject({ status: "loading", progress: 0 });
    a.resolve();
    await settle();
    expect(r.getState()).toMatchObject({ status: "loading", progress: 0.75 });
    b.resolve();
    await settle();
    expect(r.getState()).toMatchObject({ status: "ready", progress: 1 });
  });

  it("starts each task once, however often it is started", () => {
    const run = vi.fn(() => new Promise<void>(() => {}));
    const r = createReadiness([task("a", run)]);
    r.start();
    r.start();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("reports a failed task, and waits for the others before failing", async () => {
    const slow = deferred();
    const r = createReadiness([
      task("bad", () => Promise.reject(new Error("404"))),
      task("slow", () => slow.promise),
    ]);
    r.start();
    await settle();
    expect(r.getState().status).toBe("loading");
    slow.resolve();
    await settle();
    expect(r.getState()).toMatchObject({
      status: "failed",
      failed: ["Task bad"],
      done: ["slow"],
    });
  });

  it("retries only the failed task, resetting it first", async () => {
    let attempts = 0;
    const reset = vi.fn();
    const good = vi.fn(() => Promise.resolve());
    const r = createReadiness([
      task(
        "flaky",
        () =>
          attempts++ === 0 ? Promise.reject(new Error("x")) : Promise.resolve(),
        {
          reset,
        },
      ),
      task("good", good),
    ]);
    r.start();
    await settle();
    expect(r.getState().status).toBe("failed");
    r.retry();
    expect(r.getState().status).toBe("loading");
    await settle();
    expect(r.getState().status).toBe("ready");
    expect(reset).toHaveBeenCalledTimes(1);
    expect(good).toHaveBeenCalledTimes(1);
  });

  it("does not retry unless something failed", async () => {
    const run = vi.fn(() => new Promise<void>(() => {}));
    const r = createReadiness([task("a", run)]);
    r.start();
    r.retry();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("never waits forever: a task that never settles times out as a failure", async () => {
    vi.useFakeTimers();
    const r = createReadiness(
      [task("hang", () => new Promise<void>(() => {}))],
      {
        timeoutMs: 5000,
      },
    );
    r.start();
    await vi.advanceTimersByTimeAsync(4999);
    expect(r.getState().status).toBe("loading");
    await vi.advanceTimersByTimeAsync(2);
    expect(r.getState()).toMatchObject({
      status: "failed",
      failed: ["Task hang"],
    });
  });

  it("ignores a late result from an attempt that was already retried", async () => {
    vi.useFakeTimers();
    const first = deferred();
    let calls = 0;
    const r = createReadiness(
      [
        task("x", () =>
          calls++ === 0 ? first.promise : Promise.reject(new Error("again")),
        ),
      ],
      { timeoutMs: 100 },
    );
    r.start();
    await vi.advanceTimersByTimeAsync(101);
    expect(r.getState().status).toBe("failed");
    r.retry();
    first.resolve(); // the first attempt wakes up after the retry began
    await vi.advanceTimersByTimeAsync(0);
    expect(r.getState().status).toBe("failed");
  });

  it("is ready at once with no tasks", () => {
    const r = createReadiness([]);
    r.start();
    expect(r.getState().status).toBe("ready");
  });
});
