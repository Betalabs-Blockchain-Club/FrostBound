import { useEffect, type PointerEvent } from "react";
import { NO_INPUT, ROUTES, type SkateInput } from "./skating.js";
import { skateControls, type SkatingState } from "./SkatingScene.js";
import { useStore, type Store } from "./store.js";

const KEYS: Record<string, keyof SkateInput> = {
  w: "forward",
  arrowup: "forward",
  s: "back",
  arrowdown: "back",
  a: "left",
  arrowleft: "left",
  d: "right",
  arrowright: "right",
  " ": "brake",
};

const release = () => {
  skateControls.input = { ...NO_INPUT };
};

/** A button that acts for as long as it is held. */
function Hold({
  control,
  label,
}: {
  control: keyof SkateInput;
  label: string;
}) {
  const set = (on: boolean) => (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (on) event.currentTarget.setPointerCapture(event.pointerId);
    skateControls.input = { ...skateControls.input, [control]: on };
  };
  return (
    <button
      type="button"
      data-control={control}
      aria-label={control}
      onPointerDown={set(true)}
      onPointerUp={set(false)}
      onPointerCancel={set(false)}
      onContextMenu={(event) => event.preventDefault()}
    >
      {label}
    </button>
  );
}

export function SkatingHud({ store }: { store: Store<SkatingState> }) {
  const state = useStore(store);
  const route = ROUTES.find((r) => r.id === state.route)!;

  useEffect(() => {
    const key = (pressed: boolean) => (event: KeyboardEvent) => {
      const name = event.key.toLowerCase();
      if (pressed && name === "p") {
        release();
        store.set({ paused: !store.get().paused });
      } else if (pressed && name === "q") skateControls.spin = true;
      else if (KEYS[name])
        skateControls.input = {
          ...skateControls.input,
          [KEYS[name]!]: pressed,
        };
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    const down = key(true);
    const up = key(false);
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", release);
    return () => {
      release();
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", release);
    };
  }, [store]);

  const restart = (id = state.route) => {
    release();
    store.set({
      route: id,
      checkpoint: 0,
      time: 0,
      finished: null,
      paused: false,
      run: state.run + 1,
    });
  };

  return (
    <>
      <div className="fb-pastime__panel">
        <div className="fb-pastime__chips" role="group" aria-label="Route">
          {ROUTES.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={r.id === state.route}
              onClick={() => restart(r.id)}
            >
              {r.name}
            </button>
          ))}
        </div>
        <p>{route.hint}</p>
        <p aria-live="polite" data-testid="skate-progress">
          {state.finished !== null
            ? `Route complete in ${state.finished.toFixed(1)}s. Lovely skating!`
            : route.checkpoints.length
              ? `Checkpoint ${state.checkpoint}/${route.checkpoints.length} · ${state.time.toFixed(0)}s`
              : `Spins: ${state.spins}`}
        </p>
        <div className="fb-pastime__chips">
          <button
            type="button"
            onClick={() => {
              release();
              store.set({ paused: !state.paused });
            }}
          >
            {state.paused ? "Resume" : "Pause"}
          </button>
          <button type="button" onClick={() => restart()}>
            Back to start
          </button>
        </div>
        <p className="fb-pastime__help">
          Keys: W/S skate, A/D turn, Space brake, Q spin, P pause.
        </p>
      </div>
      {state.paused && <p className="fb-pastime__banner">Paused</p>}
      <div className="fb-pastime__pad fb-pastime__pad--left">
        <Hold control="left" label="↶" />
        <Hold control="right" label="↷" />
      </div>
      <div className="fb-pastime__pad fb-pastime__pad--right">
        <Hold control="forward" label="▲" />
        <Hold control="back" label="▼" />
        <Hold control="brake" label="Brake" />
        <button type="button" onClick={() => (skateControls.spin = true)}>
          Spin
        </button>
      </div>
    </>
  );
}
