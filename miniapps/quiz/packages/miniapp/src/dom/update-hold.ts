// Holds Quizmage's automatic updates off while the creator does something a reload would cut short (DECISIONS
// 2026-12-14, code review): an export, a download, a file being read, cut or stored — and an open file picker, which on
// a phone hides the page (a hidden page is a natural break for an update). Used by the screens that run those tasks and
// by the kinds' media picker; one small module, so the creator's first open loads one more chunk, not two.
import type { MiniAppContext } from "../contract.ts";

/** Starts a hold of the app's automatic updates; returns its release (safe to call more than once). */
export type HoldUpdates = () => () => void;

/**
 * Returns the host's hold (`context.shell.holdUpdates`), or one that holds nothing where the host has no updates (the
 * member is optional in the contract).
 */
export function updateHold(context: MiniAppContext): HoldUpdates {
  return () => context.shell.holdUpdates?.() ?? (() => undefined);
}

/** How many file pickers are open and tasks of {@link whileHeld} run now. */
let working = 0;

/**
 * Tells whether a file picker is open or a file is being read, made or stored ({@link openFilePicker},
 * {@link whileHeld}): whoever draws the screen for somebody else waits for that to end (agent/screen.ts).
 */
export const isWorking = (): boolean => working > 0;

/**
 * Runs `task` with updates held off; the hold ends with the task, whatever its outcome.
 * @returns what `task` returns
 */
export async function whileHeld<T>(hold: HoldUpdates, task: () => Promise<T>): Promise<T> {
  const release = hold();
  working += 1;
  try {
    return await task();
  } finally {
    working -= 1;
    release();
  }
}

/**
 * After the person is back from a file picker (the page visible and focused again, or a tap or key on it), a hold
 * still running ends after this many ms: long enough for the picker's `change` to arrive, so a browser without the
 * `cancel` event never holds updates for good.
 */
export const PICKER_RETURN_MS = 1_500;

/**
 * Opens `input`'s file picker with updates held from the tap until its `change` or `cancel` — or, as a fallback,
 * {@link PICKER_RETURN_MS} after the person is back on the page. The `change` handler starts its own hold for the
 * reading ({@link whileHeld}): it was added earlier, so it runs first and the two holds overlap.
 */
export function openFilePicker(input: HTMLInputElement, hold: HoldUpdates): void {
  const release = hold();
  const listening = new AbortController();
  let fallback: ReturnType<typeof setTimeout> | undefined;
  working += 1;
  const end = (): void => {
    if (listening.signal.aborted) return;
    working -= 1;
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
