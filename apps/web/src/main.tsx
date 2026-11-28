import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import "./style.css";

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
      <FoundationPage />
    )}
  </StrictMode>,
);
