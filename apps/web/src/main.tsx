import { lazy, StrictMode, Suspense, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import {
  createFirebaseAuthClient,
  firebaseConfigFromEnv,
} from "./auth/firebaseAuthClient.js";
import { createPlayerApi } from "./session/playerApi.js";
import { createSessionController } from "./session/sessionController.js";
import "./styles/tokens.css";
import "./style.css";

// Development-only Demo Mode (src/demo). The DEV constant makes production
// builds drop this branch and the whole module, whatever the browser holds.
const demo =
  import.meta.env.DEV && import.meta.env.VITE_DEMO_MODE === "true"
    ? (await import("./demo/index.js")).installDemo()
    : null;

const firebaseConfig = demo ? null : firebaseConfigFromEnv(import.meta.env);
const auth =
  demo?.auth ??
  (firebaseConfig ? createFirebaseAuthClient(firebaseConfig) : null);

const controller = auth
  ? createSessionController({
      auth,
      createApi: (user) =>
        createPlayerApi({ getToken: (force) => user.getIdToken(force) }),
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
