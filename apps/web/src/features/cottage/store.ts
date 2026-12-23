/** What the 3D cottage is showing, shared by the scenes and the panel. */
import type { CottageConfiguration } from "@frostbound/contracts";
import { createStore } from "../pastimes/store.js";

export const cottageStore = createStore<{
  /** The saved cottage being shown: yours, or the one you are visiting. */
  config: CottageConfiguration | null;
  /** Set while visiting; decorating is then unavailable. */
  owner: { playerId: string; name: string } | null;
  inside: boolean;
  decorating: boolean;
  slot: string | null;
  /** An item being tried in a slot, not yet placed. */
  preview: string | null;
}>({
  config: null,
  owner: null,
  inside: false,
  decorating: false,
  slot: null,
  preview: null,
});

export interface CottageView {
  config: CottageConfiguration | null;
  slot: string | null;
  preview: string | null;
}

/** The item to draw in a slot. */
export const itemAt = (view: CottageView, anchorId: string): string | null =>
  (view.slot === anchorId ? view.preview : null) ??
  view.config?.anchors[anchorId] ??
  null;
