// Which quizzes wait for the person's tap before their free clips are downloaded (agents media SPEC §6): a quiz that came
// from a file names its clips with nobody having asked for them on this device, so nothing is fetched for it until the
// person says so on the quiz's line ("Fetch n free clips"). Kept in the mini-app's own storage area through the host's
// preferences, so the wait is still there after a reload, and Settings → Your data clears it with the quizzes. A quiz
// the person still has never loses its mark, however many there are: a copy of such a quiz gets it too (screens/
// library.ts), a deleted quiz gives it up, and the marks of quizzes that are gone otherwise go when the next one is made.
import type { MiniAppContext } from "../contract.ts";

/** The host's preferences of this area. */
type Prefs = MiniAppContext["storage"]["prefs"];

/** Key inside the mini-app's storage area. */
export const CLIPS_ASK_KEY = "clips.ask";

function asking(prefs: Prefs): readonly string[] {
  const kept = prefs.get<unknown>(CLIPS_ASK_KEY, []);
  return Array.isArray(kept) ? kept.filter((one): one is string => typeof one === "string") : [];
}

/**
 * Whether a quiz's free clips wait for the person's tap.
 * @param prefs - the area's preferences
 * @param quizId - the quiz
 */
export function waitsForTap(prefs: Prefs, quizId: string): boolean {
  return asking(prefs).includes(quizId);
}

/**
 * Makes a quiz's free clips wait for the person's tap: it came from a file.
 * @param prefs - the area's preferences
 * @param quizId - the quiz
 * @param library - the ids of the quizzes on this device, when they are known: the marks of all others are dropped
 */
export function askBeforeClips(prefs: Prefs, quizId: string, library?: ReadonlySet<string>): void {
  prefs.set(CLIPS_ASK_KEY, [...asking(prefs).filter((one) => one !== quizId && (library?.has(one) ?? true)), quizId]);
}

/**
 * The person said yes: the quiz's free clips are fetched from now on.
 * @param prefs - the area's preferences
 * @param quizId - the quiz
 */
export function allowClips(prefs: Prefs, quizId: string): void {
  const left = asking(prefs).filter((one) => one !== quizId);
  if (left.length === 0) prefs.remove(CLIPS_ASK_KEY);
  else prefs.set(CLIPS_ASK_KEY, left);
}
