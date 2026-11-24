import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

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

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <FoundationPage />
  </StrictMode>,
);
