/**
 * The three free activities. They live in the existing close-ups, work without
 * any quest, and award nothing: this folder never calls the server.
 */
import { Suspense } from "react";
import { useGLTF } from "@react-three/drei";
import { polyforkAssetUrl } from "../village3d/focusedEnvironments.js";
import { CocoaHud } from "./cocoa/CocoaHud.js";
import { CocoaStage } from "./cocoa/CocoaStage.js";
import { newGame, type SimState } from "./cocoa/sim.js";
import { SkatingHud } from "./SkatingHud.js";
import {
  SkatingScene,
  skatingState,
  type SkatingState,
} from "./SkatingScene.js";
import { DEER } from "./stable.js";
import { StableHud } from "./StableHud.js";
import { StableIntro } from "./StableIntro.js";
import {
  Reindeer,
  StableScene,
  stableState,
  type StableState,
} from "./StableScene.js";
import { createStore, useStore, type Store } from "./store.js";
import "./pastimes.css";
import "./cocoa/cocoa.css";

export type Session =
  | { kind: "skating"; title: string; store: Store<SkatingState> }
  | { kind: "cocoa"; title: string; store: Store<SimState> }
  | { kind: "stable"; title: string; store: Store<StableState> };

export const PASTIMES: Readonly<
  Record<string, { start: string; open: () => Session }>
> = {
  "ice-rink": {
    start: "Start skating",
    open: () => ({
      kind: "skating",
      title: "Freestyle skating",
      store: createStore(skatingState()),
    }),
  },
  "hot-cocoa-stand": {
    start: "Make hot chocolate",
    open: () => ({
      kind: "cocoa",
      title: "Hot chocolate making",
      store: createStore(newGame()),
    }),
  },
  "reindeer-stable": {
    start: "Care for the reindeer",
    open: () => ({
      kind: "stable",
      title: "Reindeer care",
      store: createStore(stableState()),
    }),
  },
};

// Fetch the characters ahead, so starting an activity shows no loading screen.
export function preloadPastime(locationId: string): void {
  if (!PASTIMES[locationId]) return;
  for (const file of [
    "puffy-coat-kid",
    "reindeer",
    "santas-sleigh",
    "mrs-claus",
  ])
    useGLTF.preload(polyforkAssetUrl(`${file}.glb`));
}

/** The 3D half, drawn inside the close-up's canvas. */
export function PastimeScene({ session }: { session: Session }) {
  return (
    <Suspense fallback={null}>
      {session.kind === "skating" ? (
        <SkatingScene store={session.store} />
      ) : session.kind === "cocoa" ? (
        <CocoaStage store={session.store} />
      ) : (
        <StableScene store={session.store} />
      )}
    </Suspense>
  );
}

/** The reindeer standing about before anyone starts looking after them. */
export function IdleReindeer() {
  return (
    <Suspense fallback={null}>
      {DEER.map((deer) => (
        <Reindeer key={deer.id} id={deer.id} x={deer.x * 1.35} z={3.4} />
      ))}
    </Suspense>
  );
}

function PauseButton({ store }: { store: Store<{ paused: boolean }> }) {
  const { paused } = useStore(store);
  return (
    <button type="button" onClick={() => store.set({ paused: !paused })}>
      {paused ? "Resume" : "Pause"}
    </button>
  );
}

/** The on-screen half. */
export function PastimeHud({
  session,
  onExit,
}: {
  session: Session;
  onExit: () => void;
}) {
  return (
    <section
      className={`fb-pastime fb-pastime--${session.kind}`}
      aria-label={session.title}
    >
      <header>
        <h2>{session.title}</h2>
        <span>Just for fun · no rewards</span>
        {session.kind === "cocoa" && (
          <PauseButton
            store={session.store as unknown as Store<{ paused: boolean }>}
          />
        )}
        {session.kind === "stable" && (
          <PauseButton
            store={session.store as unknown as Store<{ paused: boolean }>}
          />
        )}
        <button type="button" onClick={onExit}>
          Exit activity
        </button>
      </header>
      {session.kind === "skating" ? (
        <SkatingHud store={session.store} />
      ) : session.kind === "cocoa" ? (
        <CocoaHud store={session.store} />
      ) : (
        <>
          <StableHud store={session.store} />
          <StableIntro />
        </>
      )}
    </section>
  );
}
