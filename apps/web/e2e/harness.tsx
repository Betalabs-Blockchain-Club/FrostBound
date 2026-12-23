import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { AuthClient, AuthUser } from "../src/auth/authClient.js";
import { App } from "../src/App.js";
import { createSessionController } from "../src/session/sessionController.js";
import { createPlayerApi } from "../src/session/playerApi.js";
import "../src/styles/tokens.css";
import "../src/style.css";

const params = new URLSearchParams(window.location.search);
const requestedPath = params.get("path") ?? "/explore";
const mode = params.get("mode") ?? "student";
window.history.replaceState(null, "", requestedPath);

// Two players, so a test can sign one out and the other in. `signout=hold`
// keeps the sign-out pending until the page calls `__releaseSignOut()`; `signout=fail` refuses it once.
const tokens = [
  "frostbound-playwright-student-token",
  "frostbound-playwright-second-token",
];
const userFor = (index: number): AuthUser => ({
  getIdToken: async () => tokens[index % tokens.length]!,
});
const signoutMode = params.get("signout");
let signIns = 0;
let refusedOnce = false;

// `signed-out` stays on the sign-in screen; `sign-in` starts there and
// signs a test player in when the Google button is pressed.
let notify: Parameters<AuthClient["onUserChanged"]>[0] | null = null;
const auth: AuthClient = {
  onUserChanged(listener) {
    notify = listener;
    const timer = window.setTimeout(
      () =>
        listener(
          mode === "signed-out" || mode === "sign-in" ? null : userFor(0),
        ),
      0,
    );
    return () => window.clearTimeout(timer);
  },
  signInWithGoogle: async () => {
    if (mode === "sign-in") notify?.(userFor(signIns++));
  },
  signOut: async () => {
    // `hold` keeps the sign-out pending until the test lets it go, so a slow
    // software-rendered page cannot miss the signing-out screen.
    if (signoutMode === "hold")
      await new Promise<void>((resolve) => {
        (
          window as unknown as { __releaseSignOut: () => void }
        ).__releaseSignOut = resolve;
      });
    if (signoutMode === "fail" && !refusedOnce) {
      refusedOnce = true;
      throw new Error("network");
    }
    notify?.(null);
  },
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
