// Opens a file picker with the app's automatic updates held off until the person is back from it (DECISIONS 2026-12-14,
// code review): on a phone the system picker hides the page, and a hidden page is a natural break for an update. Used by
// the creator's pickers (library, music, the media picker of the kinds' editors).

/** Starts a hold of the app's automatic updates; returns its release (safe to call more than once). */
export type HoldUpdates = () => () => void;

/**
 * After the person is back from a file picker (the page visible and focused again, or a tap or key on it), a hold
 * still running ends after this many ms: long enough for the picker's `change` to arrive, so a browser without the
 * `cancel` event never holds updates for good.
 */
export const PICKER_RETURN_MS = 1_500;

/**
 * Opens `input`'s file picker with updates held from the tap until its `change` or `cancel` — or, as a fallback,
 * {@link PICKER_RETURN_MS} after the person is back on the page. The `change` handler starts its own hold for the
 * reading (app/update-hold.ts `whileHeld`): it was added earlier, so it runs first and the two holds overlap.
 */
export function openFilePicker(input: HTMLInputElement, hold: HoldUpdates): void {
  const release = hold();
  const listening = new AbortController();
  let fallback: ReturnType<typeof setTimeout> | undefined;
  const end = (): void => {
    clearTimeout(fallback);
    listening.abort();
    release();
  };
  const onBack = (): void => {
    if (document.visibilityState !== "visible") return;
    clearTimeout(fallback);
    fallback = setTimeout(end, PICKER_RETURN_MS);
  };
  const { signal } = listening;
  input.addEventListener("change", end, { signal });
  input.addEventListener("cancel", end, { signal });
  document.addEventListener("visibilitychange", onBack, { signal });
  for (const name of ["focus", "pointerdown", "keydown"]) window.addEventListener(name, onBack, { signal, capture: true });
  input.click();
}
