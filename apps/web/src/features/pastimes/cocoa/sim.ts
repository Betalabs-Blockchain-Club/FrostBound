/**
 * The cocoa mini-game: choose a recipe and a topping, make it with a few taps,
 * serve it. Everything is a short animation that plays itself once the player
 * has tapped, so nothing can go wrong and a game takes under a minute. Pure
 * state; nothing here touches the server or awards anything.
 */
import {
  PRESETS,
  type PresetId,
  type Recipe,
  type Topping,
} from "./recipes.js";

export const STAGES = ["choose", "make", "serve"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABELS: Record<Stage, string> = {
  choose: "Choose",
  make: "Make",
  serve: "Serve",
};

/**
 * Phases wait for a tap (`milk`, `chocolate`, `stir`, `pour`) or play for a
 * moment by themselves (the rest).
 */
export const PHASES = [
  "pick",
  "milk",
  "pouringMilk",
  "chocolate",
  "dropping",
  "heating",
  "stir",
  "stirring",
  "pour",
  "pouring",
  "topping",
  "done",
] as const;
export type Phase = (typeof PHASES)[number];

export const STAGE_OF: Record<Phase, Stage> = {
  pick: "choose",
  milk: "make",
  pouringMilk: "make",
  chocolate: "make",
  dropping: "make",
  heating: "make",
  stir: "make",
  stirring: "make",
  pour: "serve",
  pouring: "serve",
  topping: "serve",
  done: "serve",
};

/** Seconds each self-playing phase lasts. */
export const DURATION = {
  pouringMilk: 1.2,
  dropping: 1.1,
  heating: 2.2,
  stirring: 1.8,
  pouring: 1.6,
  topping: 1,
} as const;
type Timed = keyof typeof DURATION;

/** What the one big button says, for each phase that waits for a tap. */
export const PROMPTS: Partial<Record<Phase, string>> = {
  milk: "Pour the milk",
  chocolate: "Add the chocolate",
  stir: "Stir!",
  pour: "Pour into the mug",
};

export interface SimState {
  phase: Phase;
  /** Seconds into the current self-playing phase. */
  t: number;
  recipeId: PresetId;
  topping: Topping | null;
  paused: boolean;
  /** What the vendor says right now. */
  say: string;
}

export const GREETING =
  "Welcome, dear! Pick a recipe and a topping, and we'll make something warm.";

const defaultTopping = (id: PresetId): Topping | null =>
  PRESETS[id].recipe.toppings[0] ?? null;

export function newGame(id: PresetId = "classic"): SimState {
  return {
    phase: "pick",
    t: 0,
    recipeId: id,
    topping: defaultTopping(id),
    paused: false,
    say: GREETING,
  };
}

export const recipeOf = (state: SimState): Recipe =>
  PRESETS[state.recipeId].recipe;
export const stageOf = (state: SimState): Stage => STAGE_OF[state.phase];
export const waitsForTap = (state: SimState) => state.phase in PROMPTS;

/* ----------------------------------------------------------------- choose */

export function pickRecipe(state: SimState, id: PresetId): SimState {
  if (state.phase !== "pick") return state;
  return {
    ...state,
    recipeId: id,
    topping: defaultTopping(id),
    say: `${PRESETS[id].name}: a lovely choice!`,
  };
}

export function pickTopping(
  state: SimState,
  topping: Topping | null,
): SimState {
  if (state.phase !== "pick") return state;
  return { ...state, topping };
}

export function start(state: SimState): SimState {
  if (state.phase !== "pick") return state;
  return {
    ...state,
    phase: "milk",
    t: 0,
    say: "First, the milk. Tap to pour!",
  };
}

/* ------------------------------------------------------------------- play */

const AFTER_TAP: Partial<Record<Phase, Timed>> = {
  milk: "pouringMilk",
  chocolate: "dropping",
  stir: "stirring",
  pour: "pouring",
};

/** The one action: tap the glowing thing. Anything else is ignored. */
export function act(state: SimState): SimState {
  const next = AFTER_TAP[state.phase];
  if (!next || state.paused) return state;
  return {
    ...state,
    phase: next,
    t: 0,
    say:
      next === "pouringMilk"
        ? "Glug, glug, glug…"
        : next === "dropping"
          ? "In it goes!"
          : next === "stirring"
            ? "Round and round…"
            : "Pour it nice and slow…",
  };
}

const NEXT: Record<Timed, { phase: Phase; say: (s: SimState) => string }> = {
  pouringMilk: { phase: "chocolate", say: () => "Now the chocolate!" },
  dropping: { phase: "heating", say: () => "Warming it up…" },
  heating: { phase: "stir", say: () => "Lovely and steamy. Give it a stir!" },
  stirring: {
    phase: "pour",
    say: () => "Smooth and glossy. Time to serve it!",
  },
  pouring: {
    phase: "topping",
    say: (s) => (s.topping ? "And now, the finishing touch…" : "Almost there…"),
  },
  topping: { phase: "done", say: (s) => reaction(s.recipeId) },
};

export const REACTIONS: Record<PresetId, string> = {
  classic: "Mmm, a proper classic! Warm and cosy. Well done, dear!",
  marshmallow: "Look at those marshmallows! Pure Christmas joy!",
  peppermint: "Peppermint and chocolate, what a treat. Wonderful!",
  cinnamon: "That smells like Christmas morning. Beautifully made!",
  extra: "Extra chocolate! Oh, you spoil us. Delicious!",
};
const reaction = (id: PresetId) => REACTIONS[id];

/** Moves time on. Returns the same object while waiting, so idle costs nothing. */
export function tick(state: SimState, dt: number): SimState {
  if (state.paused || dt <= 0) return state;
  const timed = state.phase as Timed;
  if (!(timed in DURATION)) return state;
  // A slow frame never makes time jump.
  const t = state.t + Math.min(dt, 0.25);
  if (t < DURATION[timed]) return { ...state, t };
  const next = NEXT[timed];
  // A drink with no topping is finished as soon as it is poured.
  const phase =
    timed === "pouring" && state.topping === null ? "done" : next.phase;
  return {
    ...state,
    phase,
    t: 0,
    say:
      phase === "done" && timed === "pouring"
        ? reaction(state.recipeId)
        : next.say(state),
  };
}

/** Back to choosing, keeping the recipe so "make another" is one tap away. */
export function replay(state: SimState): SimState {
  return {
    ...newGame(state.recipeId),
    topping: state.topping,
    say: "Another one? Wonderful! Change anything you like.",
  };
}

/* ------------------------------------------------------------- animation */

const ease = (p: number) => p * p * (3 - 2 * p);
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const index = (phase: Phase) => PHASES.indexOf(phase);

export interface Look {
  /** Milk in the pan, 0 to 0.7. */
  milk: number;
  /** Chocolate falling into the pan, 0 (not yet) to 1 (in). */
  drop: number;
  /** Chocolate stirred in, 0 to 1. */
  mix: number;
  /** 0 cold to 1 steaming. */
  heat: number;
  /** The stove is on. */
  burner: boolean;
  /** Spoon turning in the pan. */
  stirring: boolean;
  /** Mug fill, 0 to 0.88. */
  mug: number;
  /** The topping going on, 0 to 1. */
  topping: number;
  /** Pouring from the carton or the pan. */
  stream: "milk" | "drink" | null;
  pan: "away" | "counter" | "stove" | "pour";
  mugAt: "centre" | "side";
}

/** What the scene should show right now: everything follows from the phase. */
export function lookOf(state: SimState): Look {
  const { phase, t } = state;
  const p = (name: Timed) =>
    phase === name ? clamp(t / DURATION[name]) : null;
  const at = (name: Phase) => index(phase) >= index(name);
  const pm = p("pouringMilk");
  const dp = p("dropping");
  const ht = p("heating");
  const st = p("stirring");
  const po = p("pouring");
  const tp = p("topping");
  const preview = phase === "pick";
  return {
    milk: preview
      ? 0
      : pm !== null
        ? ease(pm) * 0.7
        : at("chocolate")
          ? po !== null
            ? 0.7 * (1 - ease(po))
            : index(phase) > index("pouring")
              ? 0
              : 0.7
          : 0,
    drop: dp !== null ? dp : at("heating") ? 1 : 0,
    mix: st !== null ? ease(st) : at("pour") ? 1 : 0,
    heat:
      ht !== null
        ? ease(ht)
        : phase === "stir" || phase === "stirring" || phase === "pour"
          ? 1
          : po !== null
            ? 1 - ease(po)
            : 0,
    burner: phase === "heating",
    stirring: phase === "stirring",
    mug: preview
      ? 0.88
      : po !== null
        ? ease(po) * 0.88
        : at("topping")
          ? 0.88
          : 0,
    topping: preview ? 1 : tp !== null ? ease(tp) : phase === "done" ? 1 : 0,
    stream: pm !== null ? "milk" : po !== null ? "drink" : null,
    pan:
      preview || at("topping")
        ? "away"
        : phase === "heating"
          ? "stove"
          : phase === "pour" || phase === "pouring"
            ? "pour"
            : "counter",
    mugAt: preview || at("topping") ? "centre" : "side",
  };
}
