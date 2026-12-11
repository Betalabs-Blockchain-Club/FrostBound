import { lazy, StrictMode, Suspense, type ComponentType } from "react";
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

const ActivitiesPreview = lazy(() =>
  import("./showcase/ActivitiesPreview.js").then((module) => ({
    default: module.ActivitiesPreview,
  })),
);

const VillageMapPreview = lazy(() =>
  import("./showcase/VillageMapPreview.js").then((module) => ({
    default: module.VillageMapPreview,
  })),
);

const CottagePreview = lazy(() =>
  import("./showcase/CottagePreview.js").then((module) => ({
    default: module.CottagePreview,
  })),
);

const Village3DPreview = lazy(() =>
  import("./showcase/Village3DPreview.js").then((module) => ({
    default: module.Village3DPreview,
  })),
);

// Dev-only preview pages, never part of the main bundle.
const PREVIEWS: Record<string, ComponentType> = {
  "/showcase": Showcase,
  "/preview/activities": ActivitiesPreview,
  "/village-map": VillageMapPreview,
  "/preview/cottage": CottagePreview,
  "/preview/village-3d": Village3DPreview,
};
const Preview = showcaseEnabled
  ? PREVIEWS[window.location.pathname.replace(/\/$/, "")]
  : undefined;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {Preview ? (
      <Suspense fallback={null}>
        <Preview />
      </Suspense>
    ) : (
      <App controller={controller} />
    )}
  </StrictMode>,
);
