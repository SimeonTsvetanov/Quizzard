// The screen after a file came into a quiz with nobody pressing for it (agents media SPEC §6–7): whichever is on show by
// then is drawn again, as soon as that takes nothing from the person (the assistant's own rule, agent/screen.ts).
import { type ScreenKeeper, createScreenKeeper } from "../agent/screen.ts";
import type { App } from "../app/state.ts";
import { tellChecklist } from "./lists.ts";

const KEEPERS = new WeakMap<App, ScreenKeeper>();

/**
 * The keeper of a creator's screen for the files that come in by themselves.
 * @param app - the mounted creator
 */
export function keeperOf(app: App): ScreenKeeper {
  const keeper = KEEPERS.get(app) ?? createScreenKeeper(app, {
    signal: app.signal,
    isOwn: (element) => !element.matches("[data-screen]"),
    ownWindow: () => ({ element: null, close: () => undefined }),
  });
  KEEPERS.set(app, keeper);
  return keeper;
}

/**
 * Shows that a quiz was changed: the open quiz's screen and its files, or the library's line of it.
 * @param app - the mounted creator
 * @param quizId - the quiz
 * @param keeper - whoever draws the screen again; {@link keeperOf} when left out
 */
export async function showChanged(app: App, quizId: string, keeper: ScreenKeeper = keeperOf(app)): Promise<void> {
  if (app.current?.quiz.id !== quizId) app.library = await app.store.list().catch(() => "error" as const);
  if (app.signal.aborted) return;
  tellChecklist(app, quizId);
  if (app.current?.quiz.id === quizId || app.route.screen === "library") keeper.redraw();
}
