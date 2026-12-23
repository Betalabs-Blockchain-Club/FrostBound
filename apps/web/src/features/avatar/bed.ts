/*
 * Going to bed and getting up, as a timeline: walk over, turn, sit on the
 * edge, lie down; and the same in reverse. No free clip has this.
 */
export const BEDSIDE = { x: 3, z: -0.2 };
export const BED = { height: 0.55, back: 0.7 };
export const WALK_SECONDS = 2.2;
export const SIT_SECONDS = 1.2;
export const LIE_SECONDS = 1.4;
export const REST_SECONDS = SIT_SECONDS + LIE_SECONDS;

export type BedPhase = "up" | "going" | "asleep" | "waking";

export interface SleepPose {
  /** 0 standing by the bed, 1 sitting on its edge. */
  sit: number;
  /** 0 upright, 1 lying flat on the mattress. */
  lie: number;
  asleep: boolean;
}

const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** `t` is seconds since the player started lying down or getting up. */
export function sleepPose(action: "sleep" | "wake", t: number): SleepPose {
  if (action === "sleep")
    return {
      sit: ease(t / SIT_SECONDS),
      lie: ease((t - SIT_SECONDS) / LIE_SECONDS),
      asleep: t >= REST_SECONDS,
    };
  return {
    lie: 1 - ease(t / LIE_SECONDS),
    sit: 1 - ease((t - LIE_SECONDS) / SIT_SECONDS),
    asleep: false,
  };
}

export interface BedFrame {
  x: number;
  z: number;
  /** Which way the character faces; 0 is towards the room. */
  heading: number;
  action: "idle" | "walk" | "sleep" | "wake";
  /** The phase this frame belongs to from now on. */
  phase: BedPhase;
}

/** Where the character is `t` seconds into a phase. */
export function bedFrame(phase: BedPhase, t: number): BedFrame {
  const at = (x: number, z: number) => ({ x, z });
  const home = at(0, 0);
  const there = Math.atan2(BEDSIDE.x, BEDSIDE.z);
  const back = Math.atan2(-BEDSIDE.x, -BEDSIDE.z);
  const along = (k: number) => at(BEDSIDE.x * k, BEDSIDE.z * k);
  if (phase === "up") return { ...home, heading: 0, action: "idle", phase };
  if (phase === "going" && t < WALK_SECONDS)
    return {
      ...along(t / WALK_SECONDS),
      heading: there,
      action: "walk",
      phase,
    };
  if (phase === "going" || phase === "asleep") {
    const done = phase === "asleep" || t >= WALK_SECONDS + REST_SECONDS;
    return {
      ...along(1),
      heading: 0,
      action: "sleep",
      phase: done ? "asleep" : "going",
    };
  }
  if (t < REST_SECONDS)
    return { ...along(1), heading: 0, action: "wake", phase };
  const walked = (t - REST_SECONDS) / WALK_SECONDS;
  if (walked < 1)
    return { ...along(1 - walked), heading: back, action: "walk", phase };
  return { ...home, heading: 0, action: "idle", phase: "up" };
}
