import {
  isAllowedAvatarId,
  validateDisplayName,
  type Me,
  type OnboardingInput,
  type ProfileUpdate,
} from "@frostbound/contracts";
import type { AuthClient, AuthUser } from "../auth/authClient.js";
import { ApiRequestError } from "../lib/api.js";
import type { PlayerApi } from "./playerApi.js";

export type SignedOutNotice = "expired" | "signedOut";

export type SessionState =
  | { status: "loading" }
  | { status: "signedOut"; notice?: SignedOutNotice }
  | { status: "onboarding"; me: Me }
  | { status: "ready"; me: Me }
  | { status: "unverified" }
  | { status: "ineligible" }
  | { status: "unavailable" }
  | { status: "error"; message: string };

export type ActionResult = { ok: true } | { ok: false; message: string };

export interface SessionControllerDeps {
  auth: AuthClient;
  createApi: (user: AuthUser) => PlayerApi;
}

/** What to say for each way the Google popup can fail; "" says nothing. */
const POPUP_ERRORS: Record<string, string> = {
  "auth/popup-closed-by-user": "Sign-in was cancelled.",
  "auth/cancelled-popup-request": "",
  "auth/user-cancelled": "Sign-in was cancelled.",
  "auth/popup-blocked":
    "Your browser blocked the Google window. Allow pop-ups and try again.",
  "auth/network-request-failed":
    "We couldn't reach Google. Check your connection and try again.",
  "auth/unauthorized-domain":
    "Google sign-in isn't enabled for this website yet.",
  "auth/operation-not-allowed": "Google sign-in isn't switched on yet.",
};

export function createSessionController(deps: SessionControllerDeps) {
  let state: SessionState = { status: "loading" };
  let api: PlayerApi | null = null;
  let currentUser: AuthUser | null = null;
  let pendingNotice: SignedOutNotice | undefined;
  const listeners = new Set<() => void>();

  function setState(next: SessionState) {
    state = next;
    for (const listener of listeners) listener();
  }

  async function endSession(notice: SignedOutNotice) {
    pendingNotice = notice;
    await deps.auth.signOut();
  }

  /** Maps an API failure onto a session state; returns false if unhandled. */
  async function handleSessionError(error: unknown): Promise<boolean> {
    if (!(error instanceof ApiRequestError)) return false;
    switch (error.code) {
      case "SESSION_EXPIRED":
      case "UNAUTHENTICATED":
        await endSession("expired");
        return true;
      case "EMAIL_NOT_VERIFIED":
        setState({ status: "unverified" });
        return true;
      case "NOT_ELIGIBLE":
        setState({ status: "ineligible" });
        return true;
      case "ACCOUNT_UNAVAILABLE":
        setState({ status: "unavailable" });
        return true;
      default:
        return false;
    }
  }

  function showMe(me: Me) {
    setState(
      me.onboardingComplete
        ? { status: "ready", me }
        : { status: "onboarding", me },
    );
  }

  async function loadPlayer() {
    if (!api) return;
    setState({ status: "loading" });
    try {
      showMe(await api.getMe());
    } catch (error) {
      if (!(await handleSessionError(error)))
        setState({
          status: "error",
          message:
            "We couldn't load your player. Check your connection and try again",
        });
    }
  }

  async function playerAction(
    run: (api: PlayerApi) => Promise<Me>,
  ): Promise<ActionResult> {
    if (!api) return { ok: false, message: "Sign in to continue" };
    try {
      showMe(await run(api));
      return { ok: true };
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === "VALIDATION_ERROR")
        return { ok: false, message: error.message };
      if (await handleSessionError(error)) return { ok: true };
      return { ok: false, message: "Something went wrong. Please try again" };
    }
  }

  return {
    getState: () => state,

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Restores any existing session. */
    start(): () => void {
      return deps.auth.onUserChanged((user) => {
        if (user) {
          currentUser = user;
          api = deps.createApi(user);
          void loadPlayer();
          return;
        }
        currentUser = null;
        api = null;
        const notice = pendingNotice;
        pendingNotice = undefined;
        setState(
          notice ? { status: "signedOut", notice } : { status: "signedOut" },
        );
      });
    },

    async signInWithGoogle(): Promise<ActionResult> {
      try {
        await deps.auth.signInWithGoogle();
        return { ok: true };
      } catch (error) {
        const code = String((error as { code?: unknown }).code);
        return {
          ok: false,
          message:
            POPUP_ERRORS[code] ?? "Google sign-in failed. Please try again.",
        };
      }
    },

    completeOnboarding(input: OnboardingInput): Promise<ActionResult> {
      const name = validateDisplayName(input.displayName);
      if (!name.ok)
        return Promise.resolve({ ok: false, message: name.message });
      if (!isAllowedAvatarId(input.avatarId))
        return Promise.resolve({ ok: false, message: "Choose an avatar" });
      return playerAction((player) =>
        player.completeOnboarding({
          displayName: name.value,
          avatarId: input.avatarId,
        }),
      );
    },

    updateProfile(update: ProfileUpdate): Promise<ActionResult> {
      if (update.displayName !== undefined) {
        const name = validateDisplayName(update.displayName);
        if (!name.ok)
          return Promise.resolve({ ok: false, message: name.message });
        update = { ...update, displayName: name.value };
      }
      return playerAction((player) => player.updateProfile(update));
    },

    retry: () => loadPlayer(),

    getAccessToken: (forceRefresh = false) => {
      if (!currentUser) throw new Error("Sign in to continue");
      return currentUser.getIdToken(forceRefresh);
    },

    signOut: () => endSession("signedOut"),
  };
}

export type SessionController = ReturnType<typeof createSessionController>;
