import { initializeApp } from "firebase/app";
import {
  getAuth,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signOut,
} from "firebase/auth";
import type { AuthClient } from "./authClient.js";

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId?: string;
}

/** Reads the public Firebase web config; returns null when not configured. */
export function firebaseConfigFromEnv(
  env: Record<string, string | undefined>,
): FirebaseWebConfig | null {
  const apiKey = env.VITE_FIREBASE_API_KEY;
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN;
  const projectId = env.VITE_FIREBASE_PROJECT_ID;
  if (!apiKey || !authDomain || !projectId) return null;
  const appId = env.VITE_FIREBASE_APP_ID;
  return { apiKey, authDomain, projectId, ...(appId ? { appId } : {}) };
}

/**
 * Firebase Authentication with email-link (passwordless) sign-in. Clicking
 * the emailed link proves mailbox ownership, so `email_verified` is true in
 * the ID token the API checks. Firebase keeps the session in local storage,
 * which is what restores returning players.
 */
export function createFirebaseAuthClient(
  config: FirebaseWebConfig,
  continueUrl: string,
): AuthClient {
  const auth = getAuth(initializeApp(config));
  return {
    onUserChanged: (listener) => onAuthStateChanged(auth, listener),
    sendSignInLink: (email) =>
      sendSignInLinkToEmail(auth, email, {
        url: continueUrl,
        handleCodeInApp: true,
      }),
    isSignInLink: (url) => isSignInWithEmailLink(auth, url),
    completeSignIn: async (email, url) => {
      await signInWithEmailLink(auth, email, url);
    },
    signOut: () => signOut(auth),
  };
}
