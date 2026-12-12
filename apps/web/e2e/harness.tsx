import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { AuthClient, AuthUser } from "../src/auth/authClient.js";
import { App } from "../src/App.js";
import { createSessionController } from "../src/session/sessionController.js";
import { createPlayerApi } from "../src/session/playerApi.js";

const params = new URLSearchParams(window.location.search);
const requestedPath = params.get("path") ?? "/explore";
const mode = params.get("mode") ?? "student";
window.history.replaceState(null, "", requestedPath);

const testUser: AuthUser = {
  getIdToken: async () => "frostbound-playwright-student-token",
};

const auth: AuthClient = {
  onUserChanged(listener) {
    const timer = window.setTimeout(
      () => listener(mode === "signed-out" ? null : testUser),
      0,
    );
    return () => window.clearTimeout(timer);
  },
  sendSignInLink: async () => undefined,
  isSignInLink: () => false,
  completeSignIn: async () => undefined,
  signOut: async () => undefined,
};

const controller = createSessionController({
  auth,
  createApi: (user) =>
    createPlayerApi({
      getToken: (forceRefresh) => user.getIdToken(forceRefresh),
    }),
  emailStore: {
    get: () => null,
    set: () => undefined,
    clear: () => undefined,
  },
  initialUrl: window.location.href,
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App controller={controller} />
  </StrictMode>,
);
