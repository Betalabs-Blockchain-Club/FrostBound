/**
 * The readiness coordinator: runs the tasks the first playable village needs
 * and reports real progress, failures and completion. It knows nothing about
 * three.js or React, so it is simple to test; `villageAssets.ts` supplies the
 * actual tasks.
 */

export interface ReadinessTask {
  id: string;
  /** Shown to the player and in diagnostics when this task fails. */
  label: string;
  /** Its share of the progress bar; bigger downloads weigh more. */
  weight?: number;
  /** Must resolve when ready, and reject (or never settle) when it is not. */
  run: () => Promise<void>;
  /** Called before a retry, e.g. to drop a failed cache entry. */
  reset?: () => void;
}

export type ReadinessStatus = "idle" | "loading" | "ready" | "failed";

export interface ReadinessState {
  status: ReadinessStatus;
  /** 0..1, the finished share of the total task weight. */
  progress: number;
  /** Ids of finished tasks. */
  done: readonly string[];
  /** Labels of tasks that failed or timed out. */
  failed: readonly string[];
}

export interface Readiness {
  getState(): ReadinessState;
  subscribe(listener: () => void): () => void;
  /** Starts every task once; further calls do nothing. */
  start(): void;
  /** Runs only the failed tasks again. */
  retry(): void;
}

export const TASK_TIMEOUT_MS = 30_000;

const IDLE: ReadinessState = {
  status: "idle",
  progress: 0,
  done: [],
  failed: [],
};

export function createReadiness(
  tasks: readonly ReadinessTask[],
  options: { timeoutMs?: number } = {},
): Readiness {
  const timeoutMs = options.timeoutMs ?? TASK_TIMEOUT_MS;
  const weight = (task: ReadinessTask) => task.weight ?? 1;
  const total = tasks.reduce((sum, task) => sum + weight(task), 0) || 1;
  const listeners = new Set<() => void>();
  const finished = new Set<string>();
  const failures = new Map<string, string>();
  let running = new Set<string>();
  let started = false;
  let state: ReadinessState = IDLE;
  // A retry starts a new generation, so a stale attempt cannot change state.
  let generation = 0;

  function publish() {
    const doneWeight = tasks
      .filter((task) => finished.has(task.id))
      .reduce((sum, task) => sum + weight(task), 0);
    const status: ReadinessStatus =
      finished.size === tasks.length
        ? "ready"
        : running.size === 0 && failures.size > 0
          ? "failed"
          : "loading";
    state = {
      status,
      progress: status === "ready" ? 1 : doneWeight / total,
      done: [...finished],
      failed: [...failures.values()],
    };
    listeners.forEach((listener) => listener());
  }

  function runTask(task: ReadinessTask, attempt: number) {
    running.add(task.id);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`${task.label} timed out`)),
        timeoutMs,
      );
    });
    Promise.race([task.run(), timeout]).then(
      () => settle(task, attempt, true),
      () => settle(task, attempt, false),
    );
    function settle(t: ReadinessTask, g: number, ok: boolean) {
      clearTimeout(timer);
      if (g !== generation) return;
      running.delete(t.id);
      if (ok) {
        finished.add(t.id);
        failures.delete(t.id);
      } else failures.set(t.id, t.label);
      publish();
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start() {
      if (started) return;
      started = true;
      if (tasks.length === 0) return publish();
      tasks.forEach((task) => runTask(task, generation));
      publish();
    },
    retry() {
      if (state.status !== "failed") return;
      generation += 1;
      running = new Set();
      for (const task of tasks) {
        if (finished.has(task.id)) continue;
        failures.delete(task.id);
        task.reset?.();
        runTask(task, generation);
      }
      publish();
    },
  };
}
