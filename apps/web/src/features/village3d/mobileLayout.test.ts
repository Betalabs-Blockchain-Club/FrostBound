import { describe, expect, it, vi } from "vitest";
import {
  layoutFromSignals,
  PHONE_SHORT_SIDE,
  readMobileLayout,
  releaseLandscapeLock,
  requestLandscapeLock,
} from "./mobileLayout.js";

const signals = {
  coarsePointer: true,
  noHover: true,
  shortSide: 390,
  viewportWidth: 390,
  viewportHeight: 844,
};

function fakeWindow(options: {
  coarse?: boolean;
  noHover?: boolean;
  screen: [number, number];
  viewport: [number, number];
}) {
  return {
    matchMedia: (query: string) =>
      ({
        matches:
          (query === "(pointer: coarse)" && (options.coarse ?? true)) ||
          (query === "(hover: none)" && (options.noHover ?? true)),
      }) as MediaQueryList,
    screen: { width: options.screen[0], height: options.screen[1] },
    innerWidth: options.viewport[0],
    innerHeight: options.viewport[1],
  } as unknown as Window;
}

describe("phone detection", () => {
  it("is a phone only with a coarse pointer, no hover and a short side under 600", () => {
    expect(PHONE_SHORT_SIDE).toBe(600);
    expect(layoutFromSignals(signals).phone).toBe(true);
    expect(layoutFromSignals({ ...signals, shortSide: 599 }).phone).toBe(true);
    expect(layoutFromSignals({ ...signals, shortSide: 600 }).phone).toBe(false);
    expect(layoutFromSignals({ ...signals, coarsePointer: false }).phone).toBe(
      false,
    );
    expect(layoutFromSignals({ ...signals, noHover: false }).phone).toBe(false);
    expect(layoutFromSignals({ ...signals, shortSide: 0 }).phone).toBe(false);
  });

  it("leaves tablets and desktops alone in either orientation", () => {
    const tablet = { ...signals, shortSide: 768 };
    expect(layoutFromSignals(tablet).phone).toBe(false);
    expect(
      layoutFromSignals({
        ...tablet,
        viewportWidth: 1024,
        viewportHeight: 768,
      }).phone,
    ).toBe(false);
    const desktop = {
      coarsePointer: false,
      noHover: false,
      shortSide: 1000,
      viewportWidth: 1440,
      viewportHeight: 1000,
    };
    expect(layoutFromSignals(desktop)).toEqual({
      phone: false,
      portrait: false,
    });
  });
});

describe("orientation from the viewport", () => {
  it("follows a rotation without changing what kind of device it is", () => {
    const upright = readMobileLayout(
      fakeWindow({ screen: [390, 844], viewport: [390, 844] }),
    );
    expect(upright).toEqual({ phone: true, portrait: true });
    for (const [width, height] of [
      [667, 375],
      [844, 390],
      [932, 430],
    ] as const) {
      const sideways = readMobileLayout(
        fakeWindow({ screen: [width, height], viewport: [width, height] }),
      );
      expect(sideways).toEqual({ phone: true, portrait: false });
    }
  });

  it("uses the shorter side when the browser reports the upright screen size", () => {
    // iOS keeps screen.width/height upright even when the phone is turned.
    const iosLandscape = readMobileLayout(
      fakeWindow({ screen: [390, 844], viewport: [844, 390] }),
    );
    expect(iosLandscape).toEqual({ phone: true, portrait: false });
  });

  it("does not treat a desktop or a touch laptop as a phone", () => {
    expect(
      readMobileLayout(
        fakeWindow({
          coarse: false,
          noHover: false,
          screen: [1440, 900],
          viewport: [1440, 900],
        }),
      ).phone,
    ).toBe(false);
  });
});

describe("landscape lock", () => {
  it("asks for landscape and reports success", async () => {
    const lock = vi.fn().mockResolvedValue(undefined);
    expect(await requestLandscapeLock({ lock })).toBe(true);
    expect(lock).toHaveBeenCalledWith("landscape");
  });

  it("treats a refusal or a missing API as normal, never an error", async () => {
    expect(
      await requestLandscapeLock({
        lock: vi.fn().mockRejectedValue(new Error("NotSupportedError")),
      }),
    ).toBe(false);
    expect(await requestLandscapeLock({})).toBe(false);
    // `undefined` falls back to the real screen.orientation, absent in Node.
    expect(await requestLandscapeLock(undefined)).toBe(false);
  });

  it("releases quietly, even when nothing was locked", () => {
    const unlock = vi.fn();
    releaseLandscapeLock({ unlock });
    expect(unlock).toHaveBeenCalledOnce();
    expect(() =>
      releaseLandscapeLock({
        unlock: () => {
          throw new Error("InvalidStateError");
        },
      }),
    ).not.toThrow();
    expect(() => releaseLandscapeLock({})).not.toThrow();
  });
});
