// Loads the menu's swipe (ui/menu-swipe.ts) only where it can act — any screen with the header's menu button on show
// (Home and the tools), on a touch screen at phone width — apart from Home's first load (DECISIONS 2026-12-11,
// 2026-12-13) and as an optional chunk: a failed load never reloads the page, and the menu button, its ✕ and Escape do
// the same without it.
import { loadOptionalChunk } from "../optional-chunk.ts";
import { isOnShow } from "./dom.ts";
import type { MenuSwipeOptions } from "./menu-swipe.ts";
import { MENU_DROPDOWN } from "./swipe.ts";

/** Whether the swipe could act now: the menu button on show, a touch screen, and the menu a side sheet, not the dropdown. */
function isSwipePlace(menuButton: HTMLElement): boolean {
  return navigator.maxTouchPoints > 0 && !matchMedia(MENU_DROPDOWN).matches && isOnShow(menuButton);
}

/**
 * Starts the menu swipe where it is used: after the first frame when the menu button is on show on a touch phone, else
 * at the first touch that lands there (an app opened on a played quiz or a phone turned sideways). A desktop or a touch
 * laptop never loads it.
 */
export function startMenuSwipeWhereUsed(options: MenuSwipeOptions): void {
  let isRequested = false;
  const request = (): void => {
    if (isRequested || !isSwipePlace(options.menuButton)) return;
    isRequested = true;
    document.removeEventListener("touchstart", request, true);
    void loadOptionalChunk("menu-swipe", () => import("./menu-swipe.ts")).then((swipe) => { swipe?.startMenuSwipe(options); });
  };
  document.addEventListener("touchstart", request, { capture: true, passive: true });
  requestAnimationFrame(() => { setTimeout(request); });
}
