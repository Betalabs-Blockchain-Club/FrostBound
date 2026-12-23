import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  LOADING_IMAGE,
  MESSAGE_INTERVAL_MS,
  loadingMessage,
  WinterVillageLoading,
} from "./WinterVillageLoading.js";

describe("winter village loading screen", () => {
  it("shows the supplied artwork, covering the screen, with a labelled progress bar", () => {
    const html = renderToStaticMarkup(<WinterVillageLoading progress={0.4} />);
    expect(
      LOADING_IMAGE.endsWith(
        "/assets/loading/Frostbound%20Winter%20Village%20Festival.webp",
      ),
    ).toBe(true);
    expect(html).toContain(`src="${LOADING_IMAGE}"`);
    expect(html).toContain('aria-label="Loading the village"');
    expect(html).toContain('aria-valuenow="40"');
    expect(html).toContain('aria-busy="true"');
  });

  it("has no value on the bar until real progress is known", () => {
    const html = renderToStaticMarkup(<WinterVillageLoading progress={null} />);
    expect(html).toContain("is-waiting");
    expect(html).not.toContain("aria-valuenow");
  });

  it("rotates through the four messages and says almost ready near the end", () => {
    const texts = [0, 1, 2, 3].map((i) => loadingMessage(i, 0.1));
    expect(new Set(texts).size).toBe(4);
    expect(texts[0]).toBe("Preparing your winter village...");
    expect(loadingMessage(4, 0.1)).toBe(texts[0]);
    expect(loadingMessage(0, 0.9)).toBe("Almost ready...");
    expect(MESSAGE_INTERVAL_MS).toBeGreaterThan(1500);
  });

  it("offers retry and sign-out, and stops claiming to be busy, when loading failed", () => {
    const html = renderToStaticMarkup(
      <WinterVillageLoading
        progress={0.5}
        failed={["The villagers"]}
        onRetry={() => {}}
        onSignOut={() => {}}
      />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("The villagers");
    expect(html).toContain("Try again");
    expect(html).toContain("Sign out");
    expect(html).toContain('aria-busy="false"');
    expect(html).not.toContain("progressbar");
  });

  it("marks itself as leaving so it can fade over the village", () => {
    const html = renderToStaticMarkup(
      <WinterVillageLoading progress={1} leaving />,
    );
    expect(html).toContain("fb-loading--leaving");
  });
});

describe("sign-out mode", () => {
  it("says goodbye with the same artwork and no village progress", () => {
    const html = renderToStaticMarkup(
      <WinterVillageLoading mode="signOut" progress={null} />,
    );
    expect(html).toContain(`src="${LOADING_IMAGE}"`);
    expect(html).toContain('data-mode="signOut"');
    expect(html).toContain("Putting the village to sleep...");
    expect(loadingMessage(1, null, "signOut")).toBe("See you next time!");
    // Even with progress near the end, it never says the village is almost ready.
    expect(loadingMessage(0, 0.95, "signOut")).not.toBe("Almost ready...");
  });

  it("explains a refused sign-out and offers retry and a way back", () => {
    const html = renderToStaticMarkup(
      <WinterVillageLoading
        mode="signOut"
        progress={null}
        failed={["sign-out"]}
        onRetry={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain("couldn&#x27;t sign you out");
    expect(html).toContain("still signed in");
    expect(html).toContain("Try again");
    expect(html).toContain("Back to the village");
  });
});
