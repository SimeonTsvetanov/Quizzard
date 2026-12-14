// The loop guard of automatic updates (pwa-moment.ts, DECISIONS 2026-12-13): when this tab last put a new version in by
// itself. Per tab, so sessionStorage, under the app's own namespace; only this storage module touches it.
import { app } from "../config.ts";

const AUTO_APPLY_KEY = `${app.id}:v1:auto-update-at`;
/** A probe written and removed at once: tells whether the guard could be written now. */
const PROBE_KEY = `${app.id}:v1:auto-update-probe`;

/** At most one automatic update per this many ms in a tab (sessionStorage): a second one falls back to the note's tap. */
export const AUTO_APPLY_GAP_MS = 5 * 60_000;

/**
 * Returns when this tab last updated by itself (ms timestamp), or null when it has not in this session.
 * @param now - the current time: storage that cannot be read counts as an update just now (no guard, no automatic update)
 */
export function readLastAutoUpdate(now: number): number | null {
  try {
    const value = Number(sessionStorage.getItem(AUTO_APPLY_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return now; // because without the loop guard an update could reload the page again and again
  }
}

/**
 * Records an automatic update in this tab now.
 * @returns false when it cannot be recorded: then none may be made (without the guard a reload could loop)
 */
export function markAutoUpdate(): boolean {
  try {
    sessionStorage.setItem(AUTO_APPLY_KEY, String(Date.now()));
    return true;
  } catch {
    return false; // because without the guard a reload could loop forever: the note that asks for the tap stays instead
  }
}

/**
 * Takes back the record of an automatic update that did not happen (a taken move whose reload never came): no reload,
 * so no loop to guard against, and the late switch of worker may go in at the next break without a tap.
 */
export function unmarkAutoUpdate(): void {
  try {
    sessionStorage.removeItem(AUTO_APPLY_KEY);
  } catch {
    // because storage that cannot be written now keeps the mark: the tap note then, as for any unwritable guard
  }
}

/**
 * Tells whether this tab's loop guard would let it update by itself now: no automatic update within
 * {@link AUTO_APPLY_GAP_MS}, and the guard can be written (page-state.ts `canHandOver`: a tab that would refuse the
 * update must not stay silent when another tab asks).
 */
export function canAutoUpdate(now: number): boolean {
  const last = readLastAutoUpdate(now);
  if (last !== null && now - last < AUTO_APPLY_GAP_MS) return false;
  try {
    sessionStorage.setItem(PROBE_KEY, "1");
    sessionStorage.removeItem(PROBE_KEY);
    return true;
  } catch {
    return false; // because a guard that cannot be written means no automatic update (markAutoUpdate)
  }
}
