// Which quizzes have a checklist in this visit (checklist.ts), for those who only tell one that its quiz was changed: an
// assistant, the queue of free clips. Apart from the checklist itself, whose code they need not load — and which would cut
// chunks out of the creator's own that every first open pays for (agents media PLAN fence 1).
import type { App } from "../app/state.ts";
import type { Checklist } from "./checklist.ts";

/** The checklists of each mounted creator, by quiz: kept for the visit, so the sheet can be closed while files go in. */
const LISTS = new WeakMap<App, Map<string, Checklist>>();

/**
 * The checklist a quiz has in this visit, made with the first call.
 * @param app - the mounted creator
 * @param quizId - the quiz
 * @param make - makes it
 */
export function keptList(app: App, quizId: string, make: () => Checklist): Checklist {
  const lists = LISTS.get(app) ?? new Map<string, Checklist>();
  LISTS.set(app, lists);
  const list = lists.get(quizId) ?? make();
  lists.set(quizId, list);
  return list;
}

/**
 * Tells a quiz's checklist that the quiz was changed from outside ({@link Checklist.quizChanged}) — when this visit has
 * one: a quiz nobody opened "Files to add" or the line for has nothing to draw again.
 * @param app - the mounted creator
 * @param quizId - the quiz that was changed
 */
export function tellChecklist(app: App, quizId: string): void {
  LISTS.get(app)?.get(quizId)?.quizChanged();
}
