/**
 * Development-only Demo Mode. Enabled by VITE_DEMO_MODE=true (see main.tsx).
 * To remove it: delete this folder, the `demo` block in main.tsx and the guard
 * in vite.config.ts.
 */
import type { AuthClient, AuthUser } from "../auth/authClient.js";
import { setApiTransport } from "../lib/api.js";
import { createDemoFetch } from "./backend.js";
import { mountDemoBadge } from "./badge.js";
import { createDemoStore, type DemoStore } from "./store.js";

/** Not a Firebase token: the real API rejects it. */
const demoUser: AuthUser = {
  getIdToken: async () => "demo-mode-not-a-real-token",
};

export function createDemoAuthClient(
  store: DemoStore,
  delayMs = 500,
): AuthClient {
  const listeners = new Set<(user: AuthUser | null) => void>();
  const emit = () =>
    listeners.forEach((listener) =>
      listener(store.get().signedIn ? demoUser : null),
    );
  const setSignedIn = (signedIn: boolean) => {
    store.update((state) => {
      state.signedIn = signedIn;
    });
    emit();
  };
  return {
    onUserChanged(listener) {
      listeners.add(listener);
      queueMicrotask(() => {
        if (listeners.has(listener))
          listener(store.get().signedIn ? demoUser : null);
      });
      return () => listeners.delete(listener);
    },
    // Stands in for the Google window: it "closes" a moment later.
    async signInWithGoogle() {
      setTimeout(() => setSignedIn(true), delayMs);
    },
    signOut: async () => setSignedIn(false),
  };
}

export function installDemo() {
  const store = createDemoStore(window.localStorage);
  setApiTransport(createDemoFetch(store));
  mountDemoBadge(store);
  return {
    auth: createDemoAuthClient(store),
  };
}
