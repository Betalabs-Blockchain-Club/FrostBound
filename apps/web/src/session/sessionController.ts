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
  | { status: "signedOut"; notice?: SignedOutNotice; error?: string }
  | { status: "linkSent"; email: string }
  | { status: "confirmEmail"; error?: string }
  | { status: "onboarding"; me: Me }
  | { status: "ready"; me: Me }
  | { status: "unverified" }
  | { status: "ineligible" }
  | { status: "unavailable" }
  | { status: "error"; message: string };

export type ActionResult = { ok: true } | { ok: false; message: string };

/** Where the email for a pending sign-in link is remembered (same device). */
export interface EmailStore {
  get(): string | null;
  set(email: string): void;
  clear(): void;
}

export interface SessionControllerDeps {
  auth: AuthClient;
  createApi: (user: AuthUser) => PlayerApi;
  emailStore: EmailStore;
  /** The page URL at startup, used to finish an email-link sign-in. */
  initialUrl: string;
  /** Removes the one-time sign-in parameters from the address bar. */
  clearSignInUrl?: () => void;
}

const SIMPLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createSessionController(deps: SessionControllerDeps) {
  let state: SessionState = { status: "loading" };
  let api: PlayerApi | null = null;
  let currentUser: AuthUser | null = null;
  let pendingNotice: SignedOutNotice | undefined;
  let awaitingLink = false;
  let linkHandled = false;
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

  async function finishLink(email: string): Promise<ActionResult> {
    try {
      await deps.auth.completeSignIn(email, deps.initialUrl);
      deps.emailStore.clear();
      deps.clearSignInUrl?.();
      awaitingLink = false;
      return { ok: true };
    } catch {
      const message =
        "That sign-in link didn't work. It may have expired or been used already";
      setState({ status: "confirmEmail", error: message });
      return { ok: false, message };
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

    /** Restores any existing session and finishes a pending sign-in link. */
    start(): () => void {
      // A sign-in link is single-use; React StrictMode may call start() twice.
      if (!linkHandled && deps.auth.isSignInLink(deps.initialUrl)) {
        linkHandled = true;
        awaitingLink = true;
        const email = deps.emailStore.get();
        if (email) void finishLink(email);
        else setState({ status: "confirmEmail" });
      }
      return deps.auth.onUserChanged((user) => {
        if (user) {
          currentUser = user;
          api = deps.createApi(user);
          void loadPlayer();
          return;
        }
        currentUser = null;
        api = null;
        if (awaitingLink) return;
        const notice = pendingNotice;
        pendingNotice = undefined;
        setState(
          notice ? { status: "signedOut", notice } : { status: "signedOut" },
        );
      });
    },

    async sendSignInLink(rawEmail: string): Promise<ActionResult> {
      const email = rawEmail.trim();
      if (!SIMPLE_EMAIL.test(email))
        return { ok: false, message: "Enter your college email address" };
      try {
        await deps.auth.sendSignInLink(email);
        deps.emailStore.set(email);
        setState({ status: "linkSent", email });
        return { ok: true };
      } catch {
        return {
          ok: false,
          message: "We couldn't send the sign-in email. Please try again",
        };
      }
    },

    /** Finishes a link opened on a device that doesn't remember the email. */
    confirmEmail(rawEmail: string): Promise<ActionResult> {
      return finishLink(rawEmail.trim());
    },

    /** Goes back from "check your inbox" to the email form. */
    useDifferentEmail() {
      deps.emailStore.clear();
      setState({ status: "signedOut" });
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
