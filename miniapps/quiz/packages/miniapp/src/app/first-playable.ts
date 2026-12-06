// The moment a quiz becomes playable — the edit that gives its first question an answer (core `canPlay` turns
// true) — noted for the quiz screen, which celebrates it once per device when Play is next on show
// (screens/celebrate.ts). A quiz that arrives playable (a sample's copy, a file, AI) has no such moment.
import { type Quiz, canPlay } from "@simeonts/quizzard-quiz-core";
import { hasCelebrated, markCelebrated } from "../storage/celebrated.ts";
import type { App } from "./state.ts";

/** The quiz of each mounted creator that just became playable and waits for its celebration. */
const waiting = new WeakMap<App, string>();

/**
 * Notes an edit that made the open quiz playable; nothing once this device has celebrated.
 * @param app - the mounted creator
 * @param before - the quiz before the edit
 * @param after - the quiz after it
 */
export function notePlayable(app: App, before: Quiz, after: Quiz): void {
  if (waiting.get(app) === after.id || hasCelebrated(app.context.storage.prefs)) return;
  const { registries } = app.env;
  if (!canPlay(before, registries) && canPlay(after, registries)) waiting.set(app, after.id);
}

/**
 * Tells whether `quiz` became playable and has not been celebrated yet.
 * @param app - the mounted creator
 * @param quiz - the id of the quiz on show
 */
export function isWaitingToCelebrate(app: App, quiz: string): boolean {
  return waiting.get(app) === quiz && !hasCelebrated(app.context.storage.prefs);
}

/**
 * Marks the celebration as shown: never again on this device.
 * @param app - the mounted creator
 */
export function finishCelebration(app: App): void {
  waiting.delete(app);
  markCelebrated(app.context.storage.prefs);
}
