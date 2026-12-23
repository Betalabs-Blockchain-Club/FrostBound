import { createStore, type Store } from "../pastimes/store.js";

export type Effect = "steady" | "twinkle" | "chase";

export interface ShopState {
  /** True while the catalogue is open and the camera faces the counter. */
  open: boolean;
  selected: string | null;
  /** Lights shop: what the sample displays are doing. */
  colour: string;
  effect: Effect;
}

export const LIGHT_COLOURS: [string, string][] = [
  ["Warm white", "#ffd27a"],
  ["Ruby", "#ff4d4d"],
  ["Emerald", "#3fe08a"],
  ["Sapphire", "#4aa8ff"],
  ["Violet", "#c07bff"],
];

export const createShopStore = (): Store<ShopState> =>
  createStore<ShopState>({
    open: false,
    selected: null,
    colour: LIGHT_COLOURS[0]![1],
    effect: "steady",
  });
