import { brush, type StableState } from "./StableScene.js";
import {
  ACCESSORIES,
  CHECKS,
  DEER,
  FOODS,
  GEAR,
  JOBS,
  TIDY,
  type Accessory,
  type Food,
  type Job,
} from "./stable.js";
import { savePreference, useStore, type Store } from "./store.js";

export function StableHud({ store }: { store: Store<StableState> }) {
  const state = useStore(store);
  const name = DEER.find((d) => d.id === state.deer)!.name;
  const worn = state.worn[state.deer] ?? [];
  const brushed = Math.round(state.brushed[state.deer] ?? 0);
  const act = (kind: "eat" | "pet", food?: Food) =>
    store.set({
      act: {
        kind,
        deer: state.deer,
        beat: (state.act?.beat ?? 0) + 1,
        ...(food ? { food } : {}),
      },
    });
  const wear = (item: Accessory) => {
    const next = {
      ...state.worn,
      [state.deer]: worn.includes(item)
        ? worn.filter((w) => w !== item)
        : [...worn, item],
    };
    store.set({ worn: next });
    savePreference("stable.accessories", next);
  };
  // Each job that has a list can also be done from the panel.
  const list = (
    items: readonly string[],
    done: number[],
    key: "tidied" | "checked",
    verb: string,
  ) => (
    <div className="fb-pastime__chips" role="group" aria-label={verb}>
      {items.map((item, i) => (
        <button
          key={item}
          type="button"
          disabled={done.includes(i)}
          onClick={() => store.set({ [key]: [...done, i] })}
        >
          {done.includes(i) ? `✓ ${item}` : `${verb} ${item.toLowerCase()}`}
        </button>
      ))}
    </div>
  );

  return (
    <div className="fb-pastime__panel">
      <div className="fb-pastime__chips" role="group" aria-label="Reindeer">
        {DEER.map((deer) => (
          <button
            key={deer.id}
            type="button"
            aria-pressed={deer.id === state.deer}
            onClick={() => store.set({ deer: deer.id, checked: [] })}
          >
            {deer.name}
          </button>
        ))}
      </div>
      <div className="fb-pastime__chips" role="group" aria-label="Care">
        {(Object.keys(JOBS) as Job[]).map((job) => (
          <button
            key={job}
            type="button"
            aria-pressed={job === state.job}
            onClick={() => store.set({ job, gear: null })}
          >
            {JOBS[job].name}
          </button>
        ))}
      </div>
      <p>{JOBS[state.job].hint}</p>
      {state.job === "feed" && (
        <div className="fb-pastime__chips" role="group" aria-label="Food">
          {(Object.keys(FOODS) as Food[]).map((food) => (
            <button key={food} type="button" onClick={() => act("eat", food)}>
              {FOODS[food].name}
            </button>
          ))}
        </div>
      )}
      {state.job === "groom" && (
        <>
          <button type="button" onClick={() => brush(store, 20)}>
            Brush
          </button>
          <p data-testid="stable-status">
            {brushed >= 100
              ? `${name}'s coat is gleaming.`
              : `Coat ${brushed}% brushed`}
          </p>
        </>
      )}
      {state.job === "pet" && (
        <button type="button" onClick={() => act("pet")}>
          Pet {name}
        </button>
      )}
      {state.job === "dress" && (
        <div className="fb-pastime__chips" role="group" aria-label="Wear">
          {(Object.keys(ACCESSORIES) as Accessory[]).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={worn.includes(item)}
              onClick={() => wear(item)}
            >
              {ACCESSORIES[item]}
            </button>
          ))}
        </div>
      )}
      {state.job === "tidy" && (
        <>
          {list(TIDY, state.tidied, "tidied", "Clear")}
          {state.tidied.length === TIDY.length && (
            <p data-testid="stable-status">The stalls are spotless.</p>
          )}
        </>
      )}
      {state.job === "inspect" && (
        <>
          {list(CHECKS, state.checked, "checked", "Check")}
          {state.checked.length === CHECKS.length && (
            <p data-testid="stable-status">
              {name}'s harness is snug and every bell rings true.
            </p>
          )}
        </>
      )}
      {state.job === "sleigh" && (
        <>
          <div className="fb-pastime__chips" role="group" aria-label="Gear">
            {GEAR.map((piece, i) => (
              <button
                key={piece}
                type="button"
                disabled={state.fitted.includes(i)}
                aria-pressed={state.gear === i}
                onClick={() => store.set({ gear: i })}
              >
                {state.fitted.includes(i) ? `✓ ${piece}` : piece}
              </button>
            ))}
          </div>
          {state.gear !== null && (
            <button
              type="button"
              onClick={() =>
                store.set({
                  fitted: [...state.fitted, state.gear!],
                  gear: null,
                })
              }
            >
              Fit the {GEAR[state.gear]!.toLowerCase()}
            </button>
          )}
          {state.fitted.length === GEAR.length && (
            <p data-testid="stable-status">The sleigh is ready to fly.</p>
          )}
        </>
      )}
    </div>
  );
}
