// Whether this page may be reloaded under the person's hands, as far as an update cares (DECISIONS 2026-12-13,
// 2026-12-14): read by the update rule (pwa-moment.ts) and by the tab-presence answer to the other tabs (pwa.ts). In
// Home's first load because every tab answers from the start; a few DOM reads only.
import { isBusy } from "./state.ts";
import { topMiniAppModal } from "./ui/toast-island.ts";

/** The parts of the page that forbid a reload now. */
export interface PageSafety {
  /** A shell task or a mini-app runs (`state.ts` `isBusy`). */
  readonly isBusy: boolean;
  /** A screen that fills the display (a played quiz, the audience window). */
  readonly isImmersive: boolean;
  /** No tool chunk is still on its way. */
  readonly isScreenReady: boolean;
  /** A dialog, sheet or menu is open (the shell's or a mini-app's), or a field has focus. */
  readonly isAnythingOpen: boolean;
}

/** A field that takes typing has focus. */
function isFieldFocused(): boolean {
  const active = document.activeElement;
  return active instanceof HTMLElement && (active.isContentEditable || active.matches("input, textarea, select"));
}

/** Reads what forbids a reload of this page now. */
export function readPageSafety(): PageSafety {
  return {
    isBusy: isBusy(),
    isImmersive: document.querySelector("[data-outlet] [data-immersive]") !== null,
    isScreenReady: document.querySelector('[data-outlet][aria-busy="true"]') === null,
    isAnythingOpen: document.querySelector("dialog[open]") !== null || topMiniAppModal() !== null || isFieldFocused(),
  };
}

/**
 * Tells whether this page could be handed to a new version without hurting anyone: out of sight, and nothing in it
 * forbids a reload — its own update rule then reloads it at once (a hidden page is a natural break).
 */
export function canHandOver(): boolean {
  const safety = readPageSafety();
  return document.visibilityState === "hidden" && !safety.isBusy && !safety.isImmersive && safety.isScreenReady && !safety.isAnythingOpen;
}
