/**
 * Shared state for one visit to an activity: the 3D scene and the HUD both
 * read it. Nothing here, or anywhere in this folder, talks to the server: the
 * free activities award nothing.
 */
import { useSyncExternalStore } from "react";

export interface Store<T> {
  get(): T;
  set(patch: Partial<T> | ((state: T) => Partial<T>)): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch) {
      state = {
        ...state,
        ...(typeof patch === "function" ? patch(state) : patch),
      };
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export const useStore = <T extends object>(store: Store<T>): T =>
  useSyncExternalStore(store.subscribe, store.get, store.get);

/** Preferences only: favourites and dress-up, never anything earned. */
export function loadPreference<T>(key: string, fallback: T): T {
  try {
    const saved = globalThis.localStorage?.getItem(`frostbound.${key}`);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function savePreference(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(
      `frostbound.${key}`,
      JSON.stringify(value),
    );
  } catch {
    // Private browsing: the choice just lasts for this visit.
  }
}
