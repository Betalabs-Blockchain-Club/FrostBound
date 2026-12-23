import { describe, expect, it, vi } from "vitest";
import { PanelController } from "./exclusivePanel.js";

/** A tiny stand-in for a panel's element: contains itself and its children. */
const element = (...inside: object[]) =>
  ({ contains: (node: object) => inside.includes(node) }) as unknown as Element;

const key = (name: string, defaultPrevented = false) => ({
  key: name,
  defaultPrevented,
  preventDefault: vi.fn(),
});

function setup() {
  const closeMenus = vi.fn();
  const controller = new PanelController(closeMenus);
  const questsInside = {};
  const progressInside = {};
  const outside = {};
  const quests = element(questsInside);
  const progress = element(progressInside);
  let keepQuests = false;
  controller.register("quests", {
    element: () => quests,
    closeOnOutside: () => !keepQuests,
  });
  controller.register("progress", {
    element: () => progress,
    closeOnOutside: () => false,
  });
  return {
    controller,
    closeMenus,
    questsInside,
    progressInside,
    outside,
    keep: (value: boolean) => (keepQuests = value),
  };
}

describe("one open panel at a time", () => {
  it("opening another panel closes the first", () => {
    const { controller } = setup();
    controller.open("progress");
    controller.open("quests");
    expect(controller.isOpen("quests")).toBe(true);
    expect(controller.isOpen("progress")).toBe(false);
    controller.open("progress");
    expect(controller.isOpen("progress")).toBe(true);
    expect(controller.isOpen("quests")).toBe(false);
  });

  it("clicking the open panel's toggle closes it, and again opens it", () => {
    const { controller } = setup();
    controller.toggle("quests");
    expect(controller.isOpen("quests")).toBe(true);
    controller.toggle("quests");
    expect(controller.current()).toBeNull();
    controller.toggle("quests");
    expect(controller.isOpen("quests")).toBe(true);
  });

  it("opening a panel closes any open popup menu, but re-opening itself does not", () => {
    const { controller, closeMenus } = setup();
    controller.open("quests");
    expect(closeMenus).toHaveBeenCalledTimes(1);
    controller.open("quests");
    expect(closeMenus).toHaveBeenCalledTimes(1);
  });

  it("closes only the panel it is asked to close", () => {
    const { controller } = setup();
    controller.open("quests");
    controller.close("progress");
    expect(controller.isOpen("quests")).toBe(true);
    controller.close("quests");
    expect(controller.current()).toBeNull();
  });

  it("tells subscribers when the open panel changes, and only then", () => {
    const { controller } = setup();
    const seen = vi.fn();
    const stop = controller.subscribe(seen);
    controller.open("quests");
    controller.open("quests");
    controller.open("progress");
    controller.close("progress");
    expect(seen).toHaveBeenCalledTimes(3);
    stop();
    controller.open("quests");
    expect(seen).toHaveBeenCalledTimes(3);
  });

  it("a panel that starts open takes the slot only if it is free", () => {
    const { controller } = setup();
    controller.claimDefault("progress");
    controller.claimDefault("quests");
    expect(controller.isOpen("progress")).toBe(true);
    expect(controller.isOpen("quests")).toBe(false);
  });
});

describe("clicking outside", () => {
  it("closes the open panel, but not for a press inside it", () => {
    const { controller, questsInside, outside } = setup();
    controller.open("quests");
    controller.pointerDown(questsInside as Node);
    expect(controller.isOpen("quests")).toBe(true);
    controller.pointerDown(outside as Node);
    expect(controller.current()).toBeNull();
  });

  it("leaves a panel open that opts out, or is being used", () => {
    const { controller, outside, keep } = setup();
    controller.open("progress");
    controller.pointerDown(outside as Node);
    expect(controller.isOpen("progress")).toBe(true);
    controller.open("quests");
    keep(true);
    controller.pointerDown(outside as Node);
    expect(controller.isOpen("quests")).toBe(true);
  });

  it("does nothing when no panel is open", () => {
    const { controller, outside } = setup();
    expect(() => controller.pointerDown(outside as Node)).not.toThrow();
    expect(controller.current()).toBeNull();
  });
});

describe("Escape", () => {
  it("closes the open panel and says it handled the key", () => {
    const { controller } = setup();
    controller.open("quests");
    const event = key("Escape");
    expect(controller.escape(event, false)).toBe(true);
    expect(controller.current()).toBeNull();
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("leaves other keys, a handled Escape, an empty slot and modal dialogs alone", () => {
    const { controller } = setup();
    controller.open("quests");
    expect(controller.escape(key("Enter"), false)).toBe(false);
    expect(controller.escape(key("Escape", true), false)).toBe(false);
    // A modal dialog is on top: Escape belongs to it.
    expect(controller.escape(key("Escape"), true)).toBe(false);
    expect(controller.isOpen("quests")).toBe(true);
    controller.close();
    expect(controller.escape(key("Escape"), false)).toBe(false);
  });
});

describe("a panel that unmounts and comes back", () => {
  it("keeps its place, so a remount does not flicker it shut", () => {
    const { controller } = setup();
    controller.open("quests");
    const stop = controller.register("quests", {
      element: () => null,
      closeOnOutside: () => true,
    });
    stop();
    expect(controller.isOpen("quests")).toBe(true);
  });
});
