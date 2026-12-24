// Before the shell deletes a mini-app's data (Settings → Your data → Clear, "Clear my data"), a mini-app that owes
// somebody a word gets to say it (contract `MiniAppEntry.beforeClear`): the quiz creator tells the relay of "Connect an
// assistant" to forget this device. Best effort and short: the data is cleared whatever the hook answers, and after
// two seconds at the latest.
import type { MiniAppContext, MiniAppEntry } from "@simeonts/quizzard-core";

/** How long the clear waits for the hooks, in milliseconds. */
export const BEFORE_CLEAR_MS = 2000;

/** The area's preferences, as a mini-app gets them. */
type Prefs = MiniAppContext["storage"]["prefs"];

/**
 * Runs the hooks of the mini-apps about to be cleared, all at once, and waits for them — never longer than the limit,
 * and never for one that fails (its code could not be fetched, its server did not answer).
 * @param entries - the registry lines whose data is cleared
 * @param prefsOf - the preferences of a line's storage area
 * @param limitMs - the longest wait
 */
export async function tellBeforeClear(entries: readonly MiniAppEntry[], prefsOf: (entry: MiniAppEntry) => Prefs, limitMs: number = BEFORE_CLEAR_MS): Promise<void> {
  const told = entries.flatMap((entry) => (entry.beforeClear === undefined ? [] : [entry.beforeClear().then((hook) => hook.default(prefsOf(entry))).catch(() => undefined)]));
  if (told.length === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => { timer = setTimeout(resolve, limitMs); });
  await Promise.race([Promise.all(told), limit]);
  clearTimeout(timer);
}
