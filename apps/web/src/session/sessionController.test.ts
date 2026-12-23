import { describe, expect, it, vi } from "vitest";
import type { Me } from "@frostbound/contracts";
import type { AuthClient, AuthUser } from "../auth/authClient.js";
import { createPlayerApi } from "./playerApi.js";
import { createSessionController } from "./sessionController.js";

const BASE = "http://api.test";

function me(onboardingComplete: boolean, displayName = ""): Me {
  return {
    player: {
      id: "player_1",
      displayName,
      avatarId: "avatar_01",
      eligibilityStatus: "eligible",
      accountStatus: "active",
      createdAt: "2026-11-26T00:00:00.000Z",
      updatedAt: "2026-11-26T00:00:00.000Z",
    },
    onboardingComplete,
  };
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}
const ok = (data: unknown) => json(200, { data, requestId: "req" });
const fail = (status: number, code: string, message = code) =>
  json(status, { error: { code, message }, requestId: "req" });

class FakeAuth implements AuthClient {
  listener: ((user: AuthUser | null) => void) | null = null;
  signInWithGoogle = vi.fn(async () => {});
  signOut = vi.fn(async () => this.emit(null));
  onUserChanged(listener: (user: AuthUser | null) => void) {
    this.listener = listener;
    return () => {
      this.listener = null;
    };
  }
  emit(user: AuthUser | null) {
    this.listener?.(user);
  }
}

function setup(responses: Response[]) {
  const auth = new FakeAuth();
  const fetcher = vi.fn<typeof fetch>();
  for (const response of responses) fetcher.mockResolvedValueOnce(response);
  const tokens: boolean[] = [];
  const user: AuthUser = {
    getIdToken: async (force) => {
      tokens.push(force === true);
      return force ? "fresh-token" : "cached-token";
    },
  };
  const controller = createSessionController({
    auth,
    createApi: (u) =>
      createPlayerApi({
        getToken: (force) => u.getIdToken(force),
        fetcher,
        baseUrl: BASE,
      }),
  });
  return { auth, fetcher, controller, user, tokens };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("session controller", () => {
  it("shows sign-in when there is no stored session", () => {
    const { auth, controller } = setup([]);
    controller.start();
    auth.emit(null);
    expect(controller.getState()).toEqual({ status: "signedOut" });
  });

  it("restores a returning, onboarded player", async () => {
    const { auth, controller, user, fetcher } = setup([
      ok(me(true, "Snowfall")),
    ]);
    controller.start();
    auth.emit(user);
    await settle();
    expect(controller.getState()).toMatchObject({
      status: "ready",
      me: { player: { displayName: "Snowfall" } },
    });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe(`${BASE}/v1/me`);
    expect(new Headers(init?.headers).get("authorization")).toBe(
      "Bearer cached-token",
    );
  });

  it("exposes tokens only while a user session is active", async () => {
    const { auth, controller, user } = setup([ok(me(true, "Snowfall"))]);
    expect(() => controller.getAccessToken()).toThrow("Sign in to continue");
    controller.start();
    auth.emit(user);
    await settle();
    await expect(controller.getAccessToken()).resolves.toBe("cached-token");
    await expect(controller.getAccessToken(true)).resolves.toBe("fresh-token");
    await controller.signOut();
    expect(() => controller.getAccessToken()).toThrow("Sign in to continue");
  });

  it("sends new players to onboarding, then into the game", async () => {
    const { auth, controller, user, fetcher } = setup([
      ok(me(false)),
      ok(me(true, "Snow Fall")),
    ]);
    controller.start();
    auth.emit(user);
    await settle();
    expect(controller.getState().status).toBe("onboarding");

    const result = await controller.completeOnboarding({
      displayName: "  Snow   Fall ",
      avatarId: "avatar_03",
    });
    expect(result).toEqual({ ok: true });
    expect(controller.getState().status).toBe("ready");
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]?.body))).toEqual({
      displayName: "Snow Fall",
      avatarId: "avatar_03",
    });
  });

  it("validates the display name before calling the API", async () => {
    const { auth, controller, user, fetcher } = setup([ok(me(false))]);
    controller.start();
    auth.emit(user);
    await settle();
    const result = await controller.completeOnboarding({
      displayName: "x",
      avatarId: "avatar_01",
    });
    expect(result.ok).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("surfaces server validation messages", async () => {
    const { auth, controller, user } = setup([
      ok(me(true, "Snowfall")),
      fail(400, "VALIDATION_ERROR", "Choose one of the available avatars"),
    ]);
    controller.start();
    auth.emit(user);
    await settle();
    expect(await controller.updateProfile({ avatarId: "avatar_02" })).toEqual({
      ok: false,
      message: "Choose one of the available avatars",
    });
    expect(controller.getState().status).toBe("ready");
  });

  it("refreshes an expired token once before giving up", async () => {
    const { auth, controller, user, tokens } = setup([
      fail(401, "SESSION_EXPIRED"),
      ok(me(true, "Snowfall")),
    ]);
    controller.start();
    auth.emit(user);
    await settle();
    expect(tokens).toEqual([false, true]);
    expect(controller.getState().status).toBe("ready");
  });

  it("signs out with a notice when the session cannot be renewed", async () => {
    const { auth, controller, user } = setup([
      fail(401, "SESSION_EXPIRED"),
      fail(401, "SESSION_EXPIRED"),
    ]);
    controller.start();
    auth.emit(user);
    await settle();
    expect(auth.signOut).toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      status: "signedOut",
      notice: "expired",
    });
  });

  it("signs out on request", async () => {
    const { auth, controller, user } = setup([ok(me(true, "Snowfall"))]);
    controller.start();
    auth.emit(user);
    await settle();
    await controller.signOut();
    expect(controller.getState()).toEqual({
      status: "signedOut",
      notice: "signedOut",
    });
  });

  it.each([
    ["NOT_ELIGIBLE", 403, "ineligible"],
    ["EMAIL_NOT_VERIFIED", 403, "unverified"],
    ["ACCOUNT_UNAVAILABLE", 403, "unavailable"],
    ["INTERNAL_ERROR", 500, "error"],
  ])("maps %s to the %s screen", async (code, status, expected) => {
    const { auth, controller, user } = setup([fail(status, code)]);
    controller.start();
    auth.emit(user);
    await settle();
    expect(controller.getState().status).toBe(expected);
  });

  it("opens Google and waits for Firebase to report the user", async () => {
    const { auth, controller } = setup([]);
    controller.start();
    auth.emit(null);
    expect(await controller.signInWithGoogle()).toEqual({ ok: true });
    expect(auth.signInWithGoogle).toHaveBeenCalledTimes(1);
    expect(controller.getState()).toEqual({ status: "signedOut" });
  });

  it.each([
    ["auth/popup-closed-by-user", "cancelled"],
    ["auth/popup-blocked", "blocked"],
    ["auth/unauthorized-domain", "isn't enabled"],
    ["auth/internal-error", "failed"],
  ])("explains %s", async (code, words) => {
    const { auth, controller } = setup([]);
    auth.signInWithGoogle.mockRejectedValueOnce({ code });
    expect(await controller.signInWithGoogle()).toMatchObject({
      ok: false,
      message: expect.stringContaining(words),
    });
  });

  it("switches from a refused account to an eligible one", async () => {
    const { auth, controller, user, fetcher } = setup([
      fail(403, "NOT_ELIGIBLE"),
      ok(me(true, "Snowfall")),
    ]);
    const other: AuthUser = { getIdToken: async () => "other-token" };
    controller.start();
    auth.emit(user);
    await settle();
    expect(controller.getState().status).toBe("ineligible");
    await controller.signOut();

    await controller.signInWithGoogle();
    auth.emit(other);
    await settle();
    expect(controller.getState().status).toBe("ready");
    const [, init] = fetcher.mock.calls[1]!;
    expect(new Headers(init?.headers).get("authorization")).toBe(
      "Bearer other-token",
    );
  });

  it("stays signed out when choosing an account is cancelled", async () => {
    const { auth, controller, fetcher } = setup([]);
    controller.start();
    auth.emit(null);
    auth.signInWithGoogle.mockRejectedValueOnce({
      code: "auth/popup-closed-by-user",
    });
    expect((await controller.signInWithGoogle()).ok).toBe(false);
    expect(controller.getState()).toEqual({ status: "signedOut" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("signing out", () => {
  const signedIn = async (responses: Response[]) => {
    const s = setup(responses);
    s.controller.start();
    s.auth.emit(s.user);
    await settle();
    return s;
  };

  it("shows the signing-out state at once and signed-out only once Firebase confirms", async () => {
    const s = await signedIn([ok(me(true, "Snowfall"))]);
    let finish!: () => void;
    s.auth.signOut.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = () => {
            s.auth.emit(null);
            resolve();
          };
        }),
    );
    const result = s.controller.signOut();
    expect(s.controller.getState()).toEqual({ status: "signingOut" });
    // Not signed out yet: the token still works until Firebase says so.
    await expect(s.controller.getAccessToken()).resolves.toBe("cached-token");
    finish();
    await result;
    expect(s.controller.getState()).toEqual({
      status: "signedOut",
      notice: "signedOut",
    });
    expect(() => s.controller.getAccessToken()).toThrow("Sign in to continue");
  });

  it("confirms the sign-out itself if Firebase never reports it", async () => {
    const s = await signedIn([ok(me(true, "Snowfall"))]);
    s.auth.signOut.mockImplementationOnce(async () => {});
    await s.controller.signOut();
    expect(s.controller.getState()).toEqual({
      status: "signedOut",
      notice: "signedOut",
    });
    expect(() => s.controller.getAccessToken()).toThrow("Sign in to continue");
  });

  it("stays signed in when sign-out fails, and can try again or go back", async () => {
    const s = await signedIn([ok(me(true, "Snowfall"))]);
    s.auth.signOut.mockRejectedValueOnce(new Error("network"));
    const failed = await s.controller.signOut();
    expect(failed.ok).toBe(false);
    expect(s.controller.getState()).toEqual({
      status: "signingOut",
      failed: true,
    });
    // Never shown as signed out, and the session still works.
    await expect(s.controller.getAccessToken()).resolves.toBe("cached-token");
    s.controller.cancelSignOut();
    expect(s.controller.getState().status).toBe("ready");

    s.auth.signOut.mockRejectedValueOnce(new Error("network"));
    await s.controller.signOut();
    expect((await s.controller.signOut()).ok).toBe(true); // second try succeeds
    expect(s.controller.getState()).toEqual({
      status: "signedOut",
      notice: "signedOut",
    });
  });

  it("clears player-scoped stores, so the next player never sees the last one's", async () => {
    const { clearSessionData, onSessionEnd } =
      await import("./sessionScope.js");
    let held: string | null = "player A's look";
    onSessionEnd(() => (held = null));
    const s = await signedIn([ok(me(true, "Snowfall"))]);
    await s.controller.signOut();
    expect(held).toBeNull();
    // A failing reset does not stop the others.
    let ran = false;
    onSessionEnd(() => {
      throw new Error("boom");
    });
    onSessionEnd(() => (ran = true));
    clearSessionData();
    expect(ran).toBe(true);
  });

  it("switching between two accounts shows each only their own data", async () => {
    const { appearanceStore } = await import("../features/avatar/store.js");
    const s = setup([ok(me(true, "Player A")), ok(me(true, "Player B"))]);
    s.controller.start();
    s.auth.emit(s.user);
    await settle();
    expect(s.controller.getState()).toMatchObject({
      status: "ready",
      me: { player: { displayName: "Player A" } },
    });
    appearanceStore.set({
      look: { ...appearanceStore.get().look, body: "other" as never },
    });
    await s.controller.signOut();
    // Player A's look is gone before anyone else signs in.
    expect(appearanceStore.get().look.body).not.toBe("other");
    expect(s.controller.getState().status).toBe("signedOut");

    const userB: AuthUser = { getIdToken: async () => "token-b" };
    s.auth.emit(userB);
    await settle();
    expect(s.controller.getState()).toMatchObject({
      status: "ready",
      me: { player: { displayName: "Player B" } },
    });
    await expect(s.controller.getAccessToken()).resolves.toBe("token-b");
    // Only two requests, one per sign-in: nothing reused from player A.
    expect(s.fetcher).toHaveBeenCalledTimes(2);
  });

  it("ends the session when another tab signs out", async () => {
    const s = await signedIn([ok(me(true, "Snowfall"))]);
    s.auth.emit(null);
    expect(s.controller.getState()).toEqual({ status: "signedOut" });
    expect(() => s.controller.getAccessToken()).toThrow("Sign in to continue");
  });
});
