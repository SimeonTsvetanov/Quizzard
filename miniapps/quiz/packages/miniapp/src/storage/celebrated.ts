// Whether this device has seen the short celebration of a first playable quiz (design research 2026-12-05, Top 10
// #10): it plays once per device. Kept in the mini-app's own storage area through the host's preferences, so
// Settings → Your data counts and clears it with the quizzes (and a cleared device celebrates once more).
import type { MiniAppContext } from "../contract.ts";

/** The host's preferences of this area. */
type Prefs = MiniAppContext["storage"]["prefs"];

/** Key inside the mini-app's storage area. */
export const CELEBRATED_KEY = "celebrated.firstPlayable";

/**
 * Tells whether this device has already celebrated a first playable quiz.
 * @param prefs - the area's preferences
 */
export function hasCelebrated(prefs: Prefs): boolean {
  return prefs.get<unknown>(CELEBRATED_KEY, false) === true;
}

/**
 * Remembers that this device has celebrated, so it never plays again here.
 * @param prefs - the area's preferences
 */
export function markCelebrated(prefs: Prefs): void {
  prefs.set(CELEBRATED_KEY, true);
}
