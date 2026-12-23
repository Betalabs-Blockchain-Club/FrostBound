import { afterEach, describe, expect, it, vi } from "vitest";
import { clearSessionData } from "./sessionScope.js";
import { appearanceStore } from "../features/avatar/store.js";

afterEach(() => vi.unstubAllGlobals());

describe("what a session end clears", () => {
  it("resets the saved avatar look and its dressing-room state", () => {
    appearanceStore.set({
      look: { ...appearanceStore.get().look, body: "other" as never },
      preview: appearanceStore.get().look,
      turn: 2,
      failed: true,
      attempt: 3,
    });
    clearSessionData();
    const state = appearanceStore.get();
    expect(state.look.body).not.toBe("other");
    expect(state).toMatchObject({
      preview: null,
      turn: 0,
      failed: false,
      attempt: 0,
    });
  });

  it("leaves wallet and transaction-recovery storage alone", () => {
    // These are device-level, not the player's: see docs/browser-storage.md.
    const local = new Map([["fb-chain-unsubmitted", '["0xabc"]']]);
    const session = new Map([["fb-chain-wallet-off", "1"]]);
    const wrap = (m: Map<string, string>) => ({
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
    });
    vi.stubGlobal("localStorage", wrap(local));
    vi.stubGlobal("sessionStorage", wrap(session));
    clearSessionData();
    expect(local.get("fb-chain-unsubmitted")).toBe('["0xabc"]');
    expect(session.get("fb-chain-wallet-off")).toBe("1");
  });
});
