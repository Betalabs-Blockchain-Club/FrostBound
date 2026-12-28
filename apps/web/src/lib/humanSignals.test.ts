import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  automationSignals,
  currentSignals,
  resetSignalsForTests,
  signalHeaders,
  startBehaviourWatch,
} from "./humanSignals.js";

type Handler = (event: Record<string, unknown>) => void;

function browser(
  navigatorValues: Record<string, unknown> = {},
  windowValues: Record<string, unknown> = {},
) {
  const handlers = new Map<string, Handler>();
  vi.stubGlobal("navigator", {
    webdriver: false,
    userAgent: "Mozilla/5.0 Chrome/120 Safari/537.36",
    ...navigatorValues,
  });
  vi.stubGlobal("screen", { width: 1920, height: 1080 });
  vi.stubGlobal("document", {});
  vi.stubGlobal("window", {
    ...windowValues,
    addEventListener: (type: string, handler: Handler) =>
      handlers.set(type, handler),
  });
  return handlers;
}

describe("automation signals", () => {
  beforeEach(() => resetSignalsForTests());
  afterEach(() => vi.unstubAllGlobals());

  it("reports nothing for an ordinary browser", () => {
    browser();
    expect(automationSignals()).toEqual([]);
    expect(signalHeaders()).toEqual({});
  });

  it("recognises a webdriver, headless or tool-driven browser", () => {
    browser(
      { webdriver: true, userAgent: "Mozilla/5.0 HeadlessChrome/120" },
      { __playwright_binding__: {}, cdc_adoQpoasnfa76pfcZLmcfl_Array: 1 },
    );
    expect(automationSignals()).toEqual([
      "webdriver",
      "headless_ua",
      "automation_globals",
    ]);
    expect(signalHeaders()["x-play-signals"]).toContain("webdriver");
  });

  it("recognises a screen of no size", () => {
    browser();
    vi.stubGlobal("screen", { width: 0, height: 0 });
    expect(automationSignals()).toContain("zero_screen");
  });
});

describe("behaviour signals", () => {
  beforeEach(() => resetSignalsForTests());
  afterEach(() => vi.unstubAllGlobals());

  const mouseDown = (
    handlers: Map<string, Handler>,
    extra: Record<string, unknown> = {},
  ) =>
    handlers.get("pointerdown")!({
      pointerType: "mouse",
      isTrusted: true,
      ...extra,
    });

  it("flags clicks that never follow any mouse movement", () => {
    const handlers = browser();
    startBehaviourWatch();
    mouseDown(handlers);
    mouseDown(handlers);
    expect(currentSignals()).not.toContain("no_pointer_movement");
    mouseDown(handlers);
    expect(currentSignals()).toContain("no_pointer_movement");
  });

  it("does not flag a person who moves the mouse to each click", () => {
    const handlers = browser();
    startBehaviourWatch();
    for (let i = 0; i < 6; i++) {
      handlers.get("pointermove")!({ pointerType: "mouse" });
      mouseDown(handlers);
    }
    expect(currentSignals()).toEqual([]);
  });

  it("flags events a script made rather than a person", () => {
    const handlers = browser();
    startBehaviourWatch();
    handlers.get("click")!({ isTrusted: false, detail: 1 });
    expect(currentSignals()).toContain("untrusted_event");
  });

  it("flags clicks that always land on the exact centre of a button", () => {
    const handlers = browser();
    startBehaviourWatch();
    const button = {
      getBoundingClientRect: () => ({
        left: 100,
        top: 50,
        width: 80,
        height: 40,
      }),
    };
    const click = (x: number, y: number) =>
      handlers.get("click")!({
        isTrusted: true,
        detail: 1,
        clientX: x,
        clientY: y,
        target: { closest: () => button },
      });
    for (let i = 0; i < 3; i++) click(140, 70);
    expect(currentSignals()).not.toContain("centered_clicks");
    click(140, 70);
    expect(currentSignals()).toContain("centered_clicks");
  });

  it("ignores keyboard activation, which has no position", () => {
    const handlers = browser();
    startBehaviourWatch();
    for (let i = 0; i < 8; i++)
      handlers.get("click")!({
        isTrusted: true,
        detail: 0,
        clientX: 0,
        clientY: 0,
      });
    expect(currentSignals()).toEqual([]);
  });
});
