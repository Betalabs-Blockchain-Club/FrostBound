import { useEffect } from "react";

const OPEN_MENUS = "details[data-menu][open]";

/**
 * Dismissal for every `<details data-menu>` popup: a press outside, Escape, or
 * choosing one of its items closes it. The summary toggle stays native.
 * A control inside the menu can opt out with `data-keep-open`, for an action
 * that answers in place (such as a copy button saying "Copied!").
 */
export function useDismissibleMenus(): void {
  useEffect(() => {
    const openMenus = () =>
      Array.from(document.querySelectorAll<HTMLDetailsElement>(OPEN_MENUS));

    const onPointerDown = (event: Event) => {
      for (const menu of openMenus()) {
        if (!menu.contains(event.target as Node)) menu.open = false;
      }
    };
    const onClick = (event: Event) => {
      const item = (event.target as Element).closest(
        "button, a[href]:not([target='_blank'])",
      );
      if (item?.closest("[data-keep-open]")) return;
      const menu = item?.closest<HTMLDetailsElement>(OPEN_MENUS);
      if (menu) menu.open = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const menus = openMenus();
      if (menus.length === 0) return;
      // The menu is the topmost layer: don't also close the surface under it.
      event.preventDefault();
      event.stopPropagation();
      for (const menu of menus) {
        if (menu.contains(document.activeElement)) {
          menu.querySelector("summary")?.focus();
        }
        menu.open = false;
      }
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);
}
