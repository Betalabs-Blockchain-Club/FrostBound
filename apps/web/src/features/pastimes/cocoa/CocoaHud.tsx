import { useEffect } from "react";
import type { Store } from "../store.js";
import { useStore } from "../store.js";
import {
  PRESETS,
  PRESET_IDS,
  TOPPINGS,
  drinkColour,
  type Topping,
} from "./recipes.js";
import {
  PROMPTS,
  STAGES,
  STAGE_LABELS,
  act,
  pickRecipe,
  pickTopping,
  replay,
  stageOf,
  start,
  waitsForTap,
  type SimState,
} from "./sim.js";

const VENDOR = "Mrs. Claus";
const toppingIds = Object.keys(TOPPINGS) as Topping[];

function Choose({ store, state }: { store: Store<SimState>; state: SimState }) {
  return (
    <>
      <div className="fb-cocoa__cards" role="group" aria-label="Recipes">
        {PRESET_IDS.map((id) => {
          const r = PRESETS[id].recipe;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={state.recipeId === id}
              onClick={() => store.set((s) => pickRecipe(s, id))}
            >
              <span
                className="fb-cocoa__swatch"
                aria-hidden="true"
                style={{ background: drinkColour(r) }}
              />
              <strong>{PRESETS[id].name}</strong>
            </button>
          );
        })}
      </div>
      <div className="fb-pastime__chips" role="group" aria-label="Topping">
        <button
          type="button"
          aria-pressed={state.topping === null}
          onClick={() => store.set((s) => pickTopping(s, null))}
        >
          No topping
        </button>
        {toppingIds.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={state.topping === t}
            onClick={() => store.set((s) => pickTopping(s, t))}
          >
            {TOPPINGS[t]}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="fb-pastime__next fb-cocoa__big"
        onClick={() => store.set((s) => start(s))}
      >
        Let’s make it!
      </button>
    </>
  );
}

function Finish({ store, state }: { store: Store<SimState>; state: SimState }) {
  return (
    <>
      <p className="fb-cocoa__title" data-testid="cocoa-done">
        <span aria-hidden="true">★ </span>
        Your {PRESETS[state.recipeId].name} is ready!
      </p>
      <button
        type="button"
        className="fb-pastime__next fb-cocoa__big"
        onClick={() => store.set((s) => replay(s))}
      >
        Make another
      </button>
    </>
  );
}

export function CocoaHud({ store }: { store: Store<SimState> }) {
  const state = useStore(store);
  const stage = stageOf(state);
  const prompt = PROMPTS[state.phase];

  // Space or Enter does the glowing thing, so the keyboard alone can play.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key !== " " && e.key !== "Enter") return;
      if (target?.closest("button, input, select, textarea, a")) return;
      if (!waitsForTap(store.get())) return;
      e.preventDefault();
      store.set((s) => act(s));
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [store]);

  return (
    <div
      className="fb-pastime__panel fb-cocoa"
      data-stage={stage}
      data-phase={state.phase}
    >
      <ol className="fb-cocoa__steps" aria-label="Progress">
        {STAGES.map((s) => (
          <li
            key={s}
            aria-current={s === stage ? "step" : undefined}
            data-done={STAGES.indexOf(s) < STAGES.indexOf(stage)}
          >
            <span>{STAGE_LABELS[s]}</span>
          </li>
        ))}
      </ol>
      <p className="fb-cocoa__say" role="status" data-testid="cocoa-say">
        <strong>{VENDOR}:</strong> {state.say}
      </p>
      <h3 className="fb-cocoa__stage" data-testid="cocoa-stage">
        {STAGE_LABELS[stage]}
      </h3>
      {state.phase === "pick" && <Choose store={store} state={state} />}
      {prompt && (
        <button
          type="button"
          className="fb-pastime__next fb-cocoa__big"
          onClick={() => store.set((s) => act(s))}
        >
          {prompt}
        </button>
      )}
      {!prompt && state.phase !== "pick" && state.phase !== "done" && (
        <p className="fb-cocoa__busy" aria-live="polite">
          {state.phase === "heating" ? "Warming up…" : "…"}
        </p>
      )}
      {state.phase === "done" && <Finish store={store} state={state} />}
    </div>
  );
}
