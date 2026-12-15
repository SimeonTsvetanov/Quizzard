// When the person last touched the page (pointer or key), and when the page last came back to them (it became visible,
// a busy task or an update hold ended, a tool's screen finished loading): the safe-moment rule of updates asks whether
// the app was touched since it started, and counts a screen's quiet time from the later of the two (update-moment.ts).
// Kept from the start, in Home's first load — a return from the pocket comes before the update code loads; the rule's own
// code loads only when a new version downloads or waits (pwa.ts).
import { IDLE_EVENT, SETTLED_EVENT } from "./state.ts";

let lastInput: number | null = null;
let lastWake: number | null = null;

/** Notes now as the moment the page came back to the person. */
function noteWake(): void {
  lastWake = Date.now();
}

/** Starts noting the last pointer or key input and the last moment the page came back to the person. */
export function trackInput(): void {
  const note = (): void => { lastInput = Date.now(); };
  window.addEventListener("pointerdown", note, { capture: true, passive: true });
  window.addEventListener("keydown", note, { capture: true });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") noteWake(); }, true);
  // The end of an export, a file picker, a busy task: what it made appears now, and the person looks at it.
  document.addEventListener(IDLE_EVENT, noteWake, true);
  document.addEventListener(SETTLED_EVENT, noteWake, true);
  const outlet = document.querySelector("[data-outlet]");
  if (!outlet) return;
  new MutationObserver(() => { if (!outlet.hasAttribute("aria-busy")) noteWake(); }).observe(outlet, { attributes: true, attributeFilter: ["aria-busy"] });
}

/** Returns the ms timestamp of the last pointer or key input since {@link trackInput}, or null when untouched. */
export const lastInputAt = (): number | null => lastInput;

/**
 * Returns the ms timestamp of the last moment the page came back to the person since {@link trackInput} — it became
 * visible, a busy task or the last update hold ended, a tool's screen finished loading —, or null when none.
 */
export const lastWakeAt = (): number | null => lastWake;
