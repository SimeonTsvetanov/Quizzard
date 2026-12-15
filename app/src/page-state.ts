// Whether this page may be reloaded under the person's hands, as far as an update cares (DECISIONS 2026-12-13,
// 2026-12-14): read by the update rule (pwa-moment.ts) and by the tab-presence answer to the other tabs (pwa.ts). In
// Home's first load because every tab answers from the start; a few DOM reads only.
import { areUpdatesHeld, isBusy } from "./state.ts";
import { canAutoUpdate } from "./storage/update-guard.ts";
import { hasPendingAction } from "./ui/toast.ts";
import { topMiniAppModal } from "./ui/toast-island.ts";

/** The parts of the page that forbid a reload now. */
export interface PageSafety {
  /** A shell task or a mini-app runs (`state.ts` `isBusy`), or a task holds updates off (`areUpdatesHeld`). */
  readonly isBusy: boolean;
  /** A screen that fills the display (a played quiz, the audience window). */
  readonly isImmersive: boolean;
  /** No tool chunk is still on its way. */
  readonly isScreenReady: boolean;
  /**
   * A dialog, sheet or menu is open (the shell's or a mini-app's), a field that takes typing has focus, or a toast's
   * Undo can still be pressed.
   */
  readonly isAnythingOpen: boolean;
}

/** Input types that take typing; a checkbox, a button or a file input with focus holds nothing. */
const TEXT_INPUT_TYPES: ReadonlySet<string> = new Set(["text", "search", "email", "url", "tel", "password", "number", "date", "datetime-local", "month", "time", "week"]);

/** A field that takes typing has focus. */
function isFieldFocused(): boolean {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(active.type);
  return active instanceof HTMLElement && (active.isContentEditable || active.matches("textarea, select"));
}

/** Tells whether the screen on show fills the display (a played quiz, the audience window: `[data-immersive]`). */
export function isImmersive(): boolean {
  return document.querySelector("[data-outlet] [data-immersive]") !== null;
}

/** Reads what forbids a reload of this page now. */
export function readPageSafety(): PageSafety {
  return {
    isBusy: isBusy() || areUpdatesHeld(),
    isImmersive: isImmersive(),
    isScreenReady: document.querySelector('[data-outlet][aria-busy="true"]') === null,
    isAnythingOpen: document.querySelector("dialog[open]") !== null || topMiniAppModal() !== null || isFieldFocused() || hasPendingAction(),
  };
}

/**
 * Tells whether this page could be handed to a new version without hurting anyone: out of sight, nothing in it forbids
 * a reload, and its own loop guard would let it update — its own update rule then reloads it at once (a hidden page is
 * a natural break). A tab whose guard would refuse keeps the old code under the new worker: it must answer.
 */
export function canHandOver(): boolean {
  const safety = readPageSafety();
  const isSafe = !safety.isBusy && !safety.isImmersive && safety.isScreenReady && !safety.isAnythingOpen;
  return document.visibilityState === "hidden" && isSafe && canAutoUpdate(Date.now());
}
