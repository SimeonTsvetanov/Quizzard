// Which of the wizard's tips this device has already shown (DESIGN-2026-12-05 §5 #7, #9): one list in the
// creator's own storage area, so Settings → Your data counts and clears it with the quizzes, and Help's
// "Show the tips again" (the shell) removes it. Read back through a check: an odd value shows no tip twice
// and never breaks a screen.
import { TIPS_PREF_KEY } from "../host-api.ts";

/** The mini-app's own small preferences (contract `storage.prefs`). */
interface Prefs {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): boolean;
  remove(key: string): void;
}

/**
 * Every tip, in the order a first visit meets them: the wizard's bubble on an empty library; `start` = the guided start
 * of a first quiz made by hand was had (its first question in the editor's simple form, screens/editor-guide.ts), and
 * `ready` its hand-over line on the quiz's page; the bubble on the stage, and its two for a game played online (`online` on the
 * teams screen where "Play online" is offered, `marking` at the first answers to mark); then the tips in context —
 * playing on a TV, Export, Undo. Ids no longer listed (`name`, `editor`, until 2026-12-13) are left out when the list is read.
 */
export const TIP_IDS = ["library", "start", "ready", "stage", "online", "marking", "tv", "export", "undo"] as const;

/** One tip. */
export type TipId = (typeof TIP_IDS)[number];

/**
 * Returns the tips already shown on this device, in {@link TIP_IDS} order; unknown or broken entries are left out.
 * @param prefs - the creator's preferences
 */
export function readSeenTips(prefs: Prefs): TipId[] {
  const kept = prefs.get<unknown>(TIPS_PREF_KEY, []);
  return Array.isArray(kept) ? TIP_IDS.filter((id) => kept.includes(id)) : [];
}

/**
 * Returns whether this device has already shown a tip.
 * @param prefs - the creator's preferences
 * @param id - the tip
 */
export function hasSeenTip(prefs: Prefs, id: TipId): boolean {
  return readSeenTips(prefs).includes(id);
}

/**
 * Remembers that a tip was shown, so it never shows again on this device (until the tips are reset).
 * @param prefs - the creator's preferences
 * @param id - the tip
 * @returns false when the browser kept it for this visit only (storage full or blocked)
 */
export function markTipSeen(prefs: Prefs, id: TipId): boolean {
  const seen = new Set<TipId>(readSeenTips(prefs)).add(id);
  return prefs.set(TIPS_PREF_KEY, TIP_IDS.filter((one) => seen.has(one)));
}

/**
 * Forgets every tip shown: each shows once more at its moment.
 * @param prefs - the creator's preferences
 */
export function resetTips(prefs: Prefs): void {
  prefs.remove(TIPS_PREF_KEY);
}
