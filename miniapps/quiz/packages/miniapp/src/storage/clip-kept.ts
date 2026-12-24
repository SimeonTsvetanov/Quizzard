// The files a quiz no longer uses but that must stay on the device for now (agents media SPEC §6): the clip or picture a
// question had before an assistant changed it stays for as long as the change can be taken back (agent/undos.ts). The
// first opening of a quiz in a visit deletes the files nothing points at (app/open-quiz.ts) — but for the ones named
// here, each until its own moment: the entry ends by itself, also on a device where "Connect an assistant" was turned
// off since. Kept through the host's preferences, so Settings → Your data clears it with the quizzes.
import type { MiniAppContext } from "../contract.ts";

/** The host's preferences of this area. */
type Prefs = MiniAppContext["storage"]["prefs"];

/** Key inside the mini-app's storage area: the files' ids, each with the moment (ms since 1970) it may go. */
export const CLIPS_KEPT_KEY = "clips.kept";

function kept(prefs: Prefs, now: number): Record<string, number> {
  const entries = Object.entries(Object(prefs.get<unknown>(CLIPS_KEPT_KEY, null)) as object);
  return Object.fromEntries(entries.filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > now));
}

function write(prefs: Prefs, files: Record<string, number>): void {
  if (Object.keys(files).length === 0) prefs.remove(CLIPS_KEPT_KEY);
  else prefs.set(CLIPS_KEPT_KEY, files);
}

/**
 * Keeps a file on the device although nothing uses it; the entries whose time is over are dropped on the way.
 * @param prefs - the area's preferences
 * @param id - the file
 * @param until - the moment it may go, in ms since 1970
 * @param now - the moment now
 */
export function keepFile(prefs: Prefs, id: string, until: number, now: number = Date.now()): void {
  write(prefs, { ...kept(prefs, now), [id]: until });
}

/**
 * A file may go again with the next sweep, when nothing uses it.
 * @param prefs - the area's preferences
 * @param id - the file
 * @param now - the moment now
 */
export function releaseFile(prefs: Prefs, id: string, now: number = Date.now()): void {
  write(prefs, Object.fromEntries(Object.entries(kept(prefs, now)).filter(([one]) => one !== id)));
}
