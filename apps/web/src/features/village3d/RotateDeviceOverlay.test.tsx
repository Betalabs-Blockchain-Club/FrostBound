import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RotateDeviceOverlay } from "./RotateDeviceOverlay.js";

describe("rotate-device overlay", () => {
  const html = renderToStaticMarkup(<RotateDeviceOverlay />);

  it("is an announced alert that tells the player what to do", () => {
    expect(html).toContain('role="alert"');
    expect(html).toContain("Turn your phone sideways");
    expect(html).toContain("landscape");
  });

  it("offers no controls to tab to and keeps the icon out of the reading order", () => {
    expect(html).not.toMatch(/<(button|a|input)\b/);
    expect(html).toContain('aria-hidden="true"');
  });
});
