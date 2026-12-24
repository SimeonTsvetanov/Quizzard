// One change at a time to a quiz that is only stored: read, change, write. The assistant's tools (agent/write.ts) and the
// clips that come in by themselves (wanted/shelf.ts) both do it, and the store itself would let the second one write over
// what the first one changed between its reading and its writing. The open quiz needs none of this: it changes in one step.
import type { App } from "./state.ts";

const LAST = new WeakMap<App, Promise<unknown>>();

/**
 * Runs `work` after every earlier one of this creator has ended, whatever its outcome.
 * @param app - the mounted creator
 * @param work - reads a stored quiz, changes it and writes it; it never waits for another `inTurn`
 */
export function inTurn<T>(app: App, work: () => Promise<T>): Promise<T> {
  const mine = (LAST.get(app) ?? Promise.resolve()).then(work, work);
  LAST.set(app, mine);
  return mine;
}
