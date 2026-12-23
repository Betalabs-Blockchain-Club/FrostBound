import { describe, expect, it } from "vitest";
import {
  PRESET_IDS,
  PRESETS,
  TOPPINGS,
  drinkColour,
  type Topping,
} from "./recipes.js";
import {
  DURATION,
  PROMPTS,
  REACTIONS,
  act,
  lookOf,
  newGame,
  pickRecipe,
  pickTopping,
  replay,
  stageOf,
  start,
  tick,
  waitsForTap,
  type Phase,
  type SimState,
} from "./sim.js";

const DT = 1 / 30;
const run = (s: SimState, seconds: number): SimState => {
  let state = s;
  for (let i = 0; i < Math.ceil(seconds / DT); i++) state = tick(state, DT);
  return state;
};
const wait = (s: SimState): SimState => {
  let state = s;
  for (
    let i = 0;
    i < 2000 && !waitsForTap(state) && state.phase !== "done";
    i++
  )
    state = tick(state, DT);
  return state;
};

/** Every tap a player makes, in order, with the phase each one leaves. */
function play(id: (typeof PRESET_IDS)[number], topping?: Topping | null) {
  let s = pickRecipe(newGame(), id);
  if (topping !== undefined) s = pickTopping(s, topping);
  s = start(s);
  const taps: Phase[] = [];
  let seconds = 0;
  while (s.phase !== "done") {
    if (waitsForTap(s)) {
      taps.push(s.phase);
      s = act(s);
    }
    const before = s;
    s = tick(s, DT);
    if (s !== before) seconds += DT;
    expect(seconds).toBeLessThan(60);
  }
  return { s, taps, seconds };
}

describe("the three-step game", () => {
  for (const id of PRESET_IDS)
    it(`${PRESETS[id].name} takes four taps and about ten seconds`, () => {
      const { s, taps, seconds } = play(id);
      expect(taps).toEqual(["milk", "chocolate", "stir", "pour"]);
      expect(s.say).toBe(REACTIONS[id]);
      expect(stageOf(s)).toBe("serve");
      // Far inside the 30 to 60 seconds a whole game, with choosing, takes.
      expect(seconds).toBeGreaterThan(5);
      expect(seconds).toBeLessThan(15);
    });

  it("goes Choose, Make, Serve", () => {
    let s = start(newGame());
    const seen = new Set([stageOf(newGame())]);
    while (s.phase !== "done") {
      seen.add(stageOf(s));
      s = waitsForTap(s) ? act(s) : tick(s, 0.25);
    }
    expect([...seen]).toEqual(["choose", "make", "serve"]);
  });

  it("puts the chosen topping on, or none", () => {
    for (const t of Object.keys(TOPPINGS) as Topping[]) {
      const { s } = play("classic", t);
      expect(s.topping).toBe(t);
      expect(lookOf(s).topping).toBe(1);
    }
    const none = play("extra", null);
    expect(none.s.topping).toBeNull();
    expect(none.taps).toHaveLength(4);
    // No topping means no topping step: it finishes as soon as it is poured.
    expect(none.seconds).toBeLessThan(play("extra").seconds);
  });

  it("starts each recipe with its own topping and a visibly different drink", () => {
    expect(pickRecipe(newGame(), "peppermint").topping).toBe("candycane");
    expect(pickRecipe(newGame(), "classic").topping).toBeNull();
    const colours = PRESET_IDS.map((id) => drinkColour(PRESETS[id].recipe));
    expect(new Set(colours).size).toBe(PRESET_IDS.length);
  });
});

describe("nothing can go wrong", () => {
  it("ignores taps while an animation plays, and waits patiently otherwise", () => {
    let s = act(start(newGame()));
    const before = s;
    expect(act(s)).toBe(before);
    s = wait(s);
    expect(s.phase).toBe("chocolate");
    for (let i = 0; i < 500; i++) s = tick(s, DT);
    expect(s.phase).toBe("chocolate");
    expect(tick(s, DT)).toBe(s);
  });

  it("cannot change the recipe once cooking has begun", () => {
    const s = start(newGame());
    expect(pickRecipe(s, "extra")).toBe(s);
    expect(pickTopping(s, "cream")).toBe(s);
  });

  it("freezes while paused, then carries on", () => {
    let s = act(start(newGame()));
    s = { ...s, paused: true };
    expect(tick(s, 1)).toBe(s);
    expect(act({ ...wait({ ...s, paused: false }), paused: true }).phase).toBe(
      "chocolate",
    );
    s = run({ ...s, paused: false }, DURATION.pouringMilk + 0.1);
    expect(s.phase).toBe("chocolate");
  });

  it("has no scoring, heat, spill or timer state at all", () => {
    const { s } = play("cinnamon");
    expect(Object.keys(s).sort()).toEqual(
      ["paused", "phase", "recipeId", "say", "t", "topping"].sort(),
    );
  });

  it("explains itself in a few words", () => {
    expect(Object.values(PROMPTS).every((p) => p!.split(" ").length <= 4)).toBe(
      true,
    );
  });
});

describe("the scene follows the game", () => {
  it("shows the finished drink while choosing, then fills as you go", () => {
    const preview = lookOf(pickRecipe(newGame(), "extra"));
    expect(preview.mug).toBeGreaterThan(0.8);
    expect(preview.mugAt).toBe("centre");
    let s = wait(act(start(newGame())));
    expect(lookOf(s).milk).toBeCloseTo(0.7);
    expect(lookOf(s).mug).toBe(0);
    s = wait(act(s));
    expect(lookOf(s).drop).toBe(1);
    expect(lookOf(s).heat).toBe(1);
    s = wait(act(s));
    expect(lookOf(s).mix).toBe(1);
    s = wait(act(s));
    expect(lookOf(s).mug).toBeCloseTo(0.88);
    expect(lookOf(s).milk).toBe(0);
  });

  it("heats by itself", () => {
    let s = act(wait(act(start(newGame()))));
    s = tick(s, 0.1);
    expect(s.phase).toBe("dropping");
    s = run(s, DURATION.dropping);
    expect(s.phase).toBe("heating");
    expect(lookOf(s).burner).toBe(true);
    s = run(s, DURATION.heating);
    expect(s.phase).toBe("stir");
    expect(lookOf(s).burner).toBe(false);
  });
});

describe("replay and exit", () => {
  it("starts again at the choosing, keeping only the recipe and topping", () => {
    const { s } = play("marshmallow", "cream");
    const again = replay(s);
    expect(again.phase).toBe("pick");
    expect(again.recipeId).toBe("marshmallow");
    expect(again.topping).toBe("cream");
    expect(lookOf(again).milk).toBe(0);
    expect(again.t).toBe(0);
    expect(again.paused).toBe(false);
  });
});
