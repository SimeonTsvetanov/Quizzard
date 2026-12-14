// Holds Quizmage's automatic updates off while the creator does something a reload would cut short (DECISIONS
// 2026-12-14, code review): an export, a download, a file being read, cut or stored — and an open file picker, which
// on a phone hides the page (a hidden page is a natural break for an update; the picker itself: dom/file-picker.ts).
// Used by the screens that run those tasks.
import type { MiniAppContext } from "../contract.ts";
import type { HoldUpdates } from "../dom/file-picker.ts";

/**
 * Returns the host's hold (`context.shell.holdUpdates`), or one that holds nothing where the host has no updates (the
 * member is optional in the contract).
 */
export function updateHold(context: MiniAppContext): HoldUpdates {
  return () => context.shell.holdUpdates?.() ?? (() => undefined);
}

/**
 * Runs `task` with updates held off; the hold ends with the task, whatever its outcome.
 * @returns what `task` returns
 */
export async function whileHeld<T>(hold: HoldUpdates, task: () => Promise<T>): Promise<T> {
  const release = hold();
  try {
    return await task();
  } finally {
    release();
  }
}
