import { describe, expect, it, vi } from "vitest";
import type { Me } from "@frostbound/contracts";
import type { AuthClient, AuthUser } from "../auth/authClient.js";
import { createPlayerApi } from "./playerApi.js";
import {
  createSessionController,
  type EmailStore,
} from "./sessionController.js";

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
  linkUrl = false;
  completeSignIn = vi.fn(async () => {});
  sendSignInLink = vi.fn(async () => {});
  signOut = vi.fn(async () => this.emit(null));
  onUserChanged(listener: (user: AuthUser | null) => void) {
    this.listener = listener;
    return () => {
      this.listener = null;
    };
  }
  isSignInLink() {
    return this.linkUrl;
  }
  emit(user: AuthUser | null) {
    this.listener?.(user);
  }
}

function memoryStore(initial: string | null = null): EmailStore {
  let value = initial;
  return {
    get: () => value,
    set: (email) => {
      value = email;
    },
    clear: () => {
      value = null;
    },
  };
}

function setup(responses: Response[], options: { store?: EmailStore } = {}) {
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
    emailStore: options.store ?? memoryStore(),
    initialUrl: "https://app.test/?oobCode=abc",
    clearSignInUrl: vi.fn(),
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

  it("sends a sign-in link and remembers the email", async () => {
    const store = memoryStore();
    const { auth, controller } = setup([], { store });
    controller.start();
    auth.emit(null);
    expect((await controller.sendSignInLink("not-an-email")).ok).toBe(false);
    expect(await controller.sendSignInLink(" snow@college.edu ")).toEqual({
      ok: true,
    });
    expect(auth.sendSignInLink).toHaveBeenCalledWith("snow@college.edu");
    expect(store.get()).toBe("snow@college.edu");
    expect(controller.getState()).toEqual({
      status: "linkSent",
      email: "snow@college.edu",
    });
  });

  it("finishes a sign-in link once, using the remembered email", async () => {
    const store = memoryStore("snow@college.edu");
    const { auth, controller } = setup([], { store });
    auth.linkUrl = true;
    controller.start()();
    controller.start(); // StrictMode remount
    auth.emit(null);
    await settle();
    expect(auth.completeSignIn).toHaveBeenCalledTimes(1);
    expect(auth.completeSignIn).toHaveBeenCalledWith(
      "snow@college.edu",
      "https://app.test/?oobCode=abc",
    );
    expect(store.get()).toBeNull();
    // Waiting for the provider to report the user, not bouncing to sign-in.
    expect(controller.getState().status).toBe("loading");
  });

  it("asks for the email when a link is opened on another device", async () => {
    const { auth, controller } = setup([]);
    auth.linkUrl = true;
    controller.start();
    auth.emit(null);
    expect(controller.getState().status).toBe("confirmEmail");
    await controller.confirmEmail("snow@college.edu");
    expect(auth.completeSignIn).toHaveBeenCalledWith(
      "snow@college.edu",
      expect.any(String),
    );
  });

  it("explains a used or expired sign-in link", async () => {
    const { auth, controller } = setup([], {
      store: memoryStore("snow@college.edu"),
    });
    auth.linkUrl = true;
    auth.completeSignIn.mockRejectedValueOnce(
      new Error("auth/invalid-action-code"),
    );
    controller.start();
    await settle();
    expect(controller.getState()).toMatchObject({
      status: "confirmEmail",
      error: expect.stringContaining("expired"),
    });
  });
});
