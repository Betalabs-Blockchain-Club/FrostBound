import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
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
 * Firebase Authentication with Google, the only way in. Firebase keeps the
 * session in local storage, which is what restores returning players, and
 * links Google to an existing account with the same verified email, so the
 * uid (and everything keyed on it) stays the same.
 */
export function createFirebaseAuthClient(
  config: FirebaseWebConfig,
): AuthClient {
  const auth = getAuth(initializeApp(config));
  const google = new GoogleAuthProvider();
  // Always offer the chooser: players switch accounts with the one button.
  google.setCustomParameters({ prompt: "select_account" });
  return {
    onUserChanged: (listener) => onAuthStateChanged(auth, listener),
    signInWithGoogle: async () => {
      await signInWithPopup(auth, google);
    },
    signOut: () => signOut(auth),
  };
}
