import type { DemoStore } from "./store.js";

/** A fixed marker outside the React tree, so no screen needs to know. */
export function mountDemoBadge(store: DemoStore): void {
  const badge = document.createElement("aside");
  badge.setAttribute("aria-label", "Demo mode");
  badge.style.cssText =
    "position:fixed;bottom:8px;left:50%;transform:translateX(-50%);z-index:2147483000;display:flex;gap:8px;align-items:center;white-space:nowrap;padding:3px 10px;border-radius:999px;background:#ffd166;color:#1d2433;font:700 11px/1.6 system-ui,sans-serif;box-shadow:0 2px 8px rgb(0 0 0/.35);pointer-events:none";
  const label = document.createElement("span");
  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "Reset demo";
  reset.style.cssText =
    "all:unset;cursor:pointer;text-decoration:underline;pointer-events:auto";
  reset.addEventListener("click", () => {
    store.reset();
    window.location.reload();
  });
  const render = () => {
    const { signedIn } = store.get();
    label.textContent = signedIn
      ? "DEMO MODE · simulated data"
      : "DEMO MODE · enter any email to sign in";
    reset.style.display = signedIn ? "" : "none";
  };
  render();
  store.subscribe(render);
  badge.append(label, reset);
  document.body.append(badge);
}
