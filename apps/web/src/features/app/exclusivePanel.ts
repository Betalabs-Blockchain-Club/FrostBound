import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";

/**
 * One open panel at a time. HUD panels (quests, village progress, ...) share
 * this state instead of each keeping its own `open` flag, so opening one puts
 * the other away. The native `<details data-menu>` popups (player menu, music,
 * help, ...) are part of the same rule: opening a panel closes them, and
 * opening one of them closes the panel. Modal dialogs (role="dialog") stay
 * independent: Escape goes to the dialog first.
 */
const OPEN_DETAILS = "details[data-menu][open]";

export function closeDetailsMenus(except?: Element | null): void {
  if (typeof document === "undefined") return;
  for (const menu of document.querySelectorAll<HTMLDetailsElement>(
    OPEN_DETAILS,
  ))
    if (menu !== except) menu.open = false;
}

interface Registration {
  element: () => Element | null;
  /** A press elsewhere closes it. */
  closeOnOutside: () => boolean;
}

export class PanelController {
  private active: string | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly registered = new Map<string, Registration>();

  constructor(private readonly closeMenus: () => void = closeDetailsMenus) {}

  current = (): string | null => this.active;
  isOpen = (id: string): boolean => this.active === id;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(id: string | null): void {
    if (this.active === id) return;
    this.active = id;
    this.listeners.forEach((listener) => listener());
  }

  /** Opens `id`, closing whatever else was open, panel or popup menu. */
  open = (id: string): void => {
    if (this.active !== id) this.closeMenus();
    this.set(id);
  };

  /** Closes `id`, or whatever is open if no id is given. */
  close = (id?: string): void => {
    if (id === undefined || this.active === id) this.set(null);
  };

  toggle = (id: string): void =>
    this.active === id ? this.close(id) : this.open(id);

  /** A panel that starts open takes the slot only if nothing has it. */
  claimDefault = (id: string): void => {
    if (this.active === null) this.active = id;
  };

  register = (id: string, registration: Registration): (() => void) => {
    this.registered.set(id, registration);
    return () => {
      // The slot is kept: a remount (or React's dev double-mount) comes back as it was.
      if (this.registered.get(id) === registration) this.registered.delete(id);
    };
  };

  /** A press at `target`: closes the open panel if it was outside it. */
  pointerDown = (target: Node | null): void => {
    const id = this.active;
    const registration = id ? this.registered.get(id) : undefined;
    if (!registration?.closeOnOutside()) return;
    const element = registration.element();
    if (element && target && !element.contains(target)) this.close(id!);
  };

  /** Escape: closes the open panel unless a modal dialog is on top. */
  escape = (
    event: { key: string; defaultPrevented: boolean; preventDefault(): void },
    modalOpen: boolean,
  ): boolean => {
    if (event.key !== "Escape" || event.defaultPrevented || modalOpen)
      return false;
    if (this.active === null) return false;
    event.preventDefault();
    this.close();
    return true;
  };
}

export const panels = new PanelController();

let installed = 0;
let uninstall: (() => void) | undefined;

function installListeners(): () => void {
  if (installed++ === 0 && typeof document !== "undefined") {
    const down = (event: Event) => panels.pointerDown(event.target as Node);
    const key = (event: KeyboardEvent) =>
      panels.escape(event, Boolean(document.querySelector('[role="dialog"]')));
    // A popup menu opening (even from code) puts the open panel away.
    const toggled = (event: Event) => {
      const menu = event.target;
      if (
        menu instanceof HTMLDetailsElement &&
        menu.matches("[data-menu]") &&
        menu.open
      ) {
        panels.close();
        closeDetailsMenus(menu);
      }
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    document.addEventListener("toggle", toggled, true);
    uninstall = () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
      document.removeEventListener("toggle", toggled, true);
    };
  }
  return () => {
    if (--installed === 0) uninstall?.();
  };
}

/** A panel that shares the one open slot. */
export function useExclusivePanel(
  id: string,
  options: {
    ref: RefObject<Element | null>;
    defaultOpen?: boolean;
    /** Default true: a press elsewhere closes it. */
    closeOnOutside?: boolean;
    /** Stays open regardless, e.g. while something inside it is being played. */
    keepOpen?: boolean;
  },
) {
  const {
    ref,
    defaultOpen = false,
    closeOnOutside = true,
    keepOpen = false,
  } = options;
  useState(() => {
    if (defaultOpen) panels.claimDefault(id);
  });
  const open = useSyncExternalStore(
    panels.subscribe,
    () => panels.isOpen(id),
    () => defaultOpen && [null, id].includes(panels.current()),
  );
  // Read at press time, so a changing option does not re-register the panel.
  const latest = useRef({ closeOnOutside, keepOpen });
  latest.current = { closeOnOutside, keepOpen };
  useEffect(() => {
    const release = installListeners();
    const unregister = panels.register(id, {
      element: () => ref.current,
      closeOnOutside: () =>
        latest.current.closeOnOutside && !latest.current.keepOpen,
    });
    return () => {
      unregister();
      release();
    };
  }, [id, ref]);
  return {
    open,
    toggle: () => panels.toggle(id),
    close: () => panels.close(id),
  };
}
