import { describe, expect, it, vi } from "vitest";

const popups: Array<Record<string, string>> = [];

vi.mock("firebase/app", () => ({ initializeApp: () => ({}) }));
vi.mock("firebase/auth", () => ({
  getAuth: () => ({}),
  GoogleAuthProvider: class {
    parameters: Record<string, string> = {};
    setCustomParameters(next: Record<string, string>) {
      this.parameters = next;
    }
  },
  signInWithPopup: async (
    _auth: unknown,
    provider: { parameters: Record<string, string> },
  ) => popups.push(provider.parameters),
  onAuthStateChanged: () => () => undefined,
  signOut: async () => undefined,
}));

const { createFirebaseAuthClient } = await import("./firebaseAuthClient.js");

describe("Google popup", () => {
  it("always asks which account to use", async () => {
    const auth = createFirebaseAuthClient({
      apiKey: "k",
      authDomain: "d",
      projectId: "p",
    });
    await auth.signInWithGoogle();
    await auth.signInWithGoogle();
    expect(popups).toEqual([
      { prompt: "select_account" },
      { prompt: "select_account" },
    ]);
  });
});
