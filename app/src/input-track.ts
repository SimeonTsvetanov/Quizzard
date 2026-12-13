// When the person last touched the page (pointer or key): the safe-moment rule of updates asks whether the app was
// touched since it started, and how long ago (update-moment.ts). Kept from the start, in Home's first load; the rule's
// own code loads only when a new version waits (pwa.ts).

let lastInput: number | null = null;

/** Starts noting the last pointer or key input. */
export function trackInput(): void {
  const note = (): void => { lastInput = Date.now(); };
  window.addEventListener("pointerdown", note, { capture: true, passive: true });
  window.addEventListener("keydown", note, { capture: true });
}

/** Returns the ms timestamp of the last pointer or key input since {@link trackInput}, or null when untouched. */
export const lastInputAt = (): number | null => lastInput;
