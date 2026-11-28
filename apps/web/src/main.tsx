import { lazy, StrictMode, Suspense } from "react";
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
import "./styles/tokens.css";
import "./style.css";

const EMAIL_KEY = "frostbound.pendingSignInEmail";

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

// Loaded on demand so the showcase never ships in the main bundle.
const Showcase = lazy(() =>
  import("./showcase/Showcase.js").then((module) => ({
    default: module.Showcase,
  })),
);

const showcaseEnabled =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_SHOWCASE === "true";

function FoundationPage() {
  return (
    <main>
      <p className="eyebrow">
        A Little World. A Thousand Little Moments. One Christmas.
      </p>
      <h1>FROSTBOUND</h1>
      <p>Shared application foundation is ready.</p>
      <p className="note">
        The player experience will appear here as feature modules are
        integrated.
      </p>
    </main>
  );
}

const isShowcase =
  showcaseEnabled &&
  window.location.pathname.replace(/\/$/, "") === "/showcase";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isShowcase ? (
      <Suspense fallback={null}>
        <Showcase />
      </Suspense>
    ) : (
      <App controller={controller} />
    )}
  </StrictMode>,
);