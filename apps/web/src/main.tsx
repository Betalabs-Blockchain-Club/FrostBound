import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import {
  createFirebaseAuthClient,
  firebaseConfigFromEnv,
} from "./auth/firebaseAuthClient.js";
import { createPlayerApi } from "./session/playerApi.js";
import {
  createSessionController,
  type EmailStore,
} from "./session/sessionController.js";
import "./style.css";

const EMAIL_KEY = "frostbound.pendingSignInEmail";

// Storage can be unavailable (private mode, blocked site data); sign-in then
// falls back to asking for the email again.
const emailStore: EmailStore = {
  get: () => {
    try {
      return window.localStorage.getItem(EMAIL_KEY);
    } catch {
      return null;
    }
  },
  set: (email) => {
    try {
      window.localStorage.setItem(EMAIL_KEY, email);
    } catch {
      /* ignore */
    }
  },
  clear: () => {
    try {
      window.localStorage.removeItem(EMAIL_KEY);
    } catch {
      /* ignore */
    }
  },
};

const firebaseConfig = firebaseConfigFromEnv(import.meta.env);
const controller = firebaseConfig
  ? createSessionController({
      auth: createFirebaseAuthClient(
        firebaseConfig,
        `${window.location.origin}/`,
      ),
      createApi: (user) =>
        createPlayerApi({ getToken: (force) => user.getIdToken(force) }),
      emailStore,
      initialUrl: window.location.href,
      clearSignInUrl: () =>
        window.history.replaceState(null, "", window.location.pathname),
    })
  : null;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App controller={controller} />
  </StrictMode>,
);
