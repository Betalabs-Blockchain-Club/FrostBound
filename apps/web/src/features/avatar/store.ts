/**
 * The one saved look. The dressing room changes it and every 3D view reads it,
 * so the avatar is the same everywhere.
 */
import {
  DEFAULT_APPEARANCE,
  type AvatarAppearance,
} from "@frostbound/contracts";
import { createStore } from "../pastimes/store.js";
import type { BedPhase } from "./bed.js";
import { onSessionEnd } from "../../session/sessionScope.js";

export const appearanceStore = createStore<{
  look: AvatarAppearance;
  /** An unsaved look being tried in the dressing room, and which way it faces. */
  preview: AvatarAppearance | null;
  turn: number;
  /** Where the player is in going to bed or getting up. */
  bed: BedPhase;
  /** The character's files would not load, and how often we have retried. */
  failed: boolean;
  attempt: number;
}>({
  look: DEFAULT_APPEARANCE,
  preview: null,
  turn: 0,
  bed: "up",
  failed: false,
  attempt: 0,
});

/* Presses during a transition do nothing, so it can never start twice. */
export const goToBed = () =>
  appearanceStore.set((state) => (state.bed === "up" ? { bed: "going" } : {}));
export const wakeUp = () =>
  appearanceStore.set((state) =>
    state.bed === "asleep" ? { bed: "waking" } : {},
  );
export const retryAvatar = () =>
  appearanceStore.set((state) => ({
    failed: false,
    attempt: state.attempt + 1,
  }));

// The saved look is the signed-in player's: never carry it to the next one.
onSessionEnd(() =>
  appearanceStore.set({
    look: DEFAULT_APPEARANCE,
    preview: null,
    turn: 0,
    bed: "up",
    failed: false,
    attempt: 0,
  }),
);
