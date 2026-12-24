// Files still on their way when "Files to add" is closed (agents media SPEC §7): the work goes on, and once the last is
// done a toast says so and the screen — whichever is on show by then — is drawn again, as soon as that takes nothing from
// the person (the assistant's own rule, agent/screen.ts).
import { type ScreenKeeper, createScreenKeeper } from "../agent/screen.ts";
import type { App } from "../app/state.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import type { Checklist } from "./checklist.ts";
import { type WantedRow, isOnItsWay } from "./rows.ts";

const KEEPERS = new WeakMap<App, ScreenKeeper>();

function keeperOf(app: App): ScreenKeeper {
  const keeper = KEEPERS.get(app) ?? createScreenKeeper(app, {
    signal: app.signal,
    isOwn: (element) => !element.matches("[data-screen]"),
    ownWindow: () => ({ element: null, close: () => undefined }),
  });
  KEEPERS.set(app, keeper);
  return keeper;
}

/** Says what became of the files; the ones that did not get in have the last word. */
function report(app: App, rows: readonly WantedRow[]): void {
  const words = WANTED_WORDS[app.lang];
  const added = rows.filter(({ state }) => state.kind === "filled").length;
  const failed = rows.filter(({ state }) => state.kind === "open" && state.text !== null).length;
  if (failed > 0) app.context.shell.toast(words.notAdded(failed), { tone: "error" });
  else if (added > 0) app.context.shell.toast(words.added(added));
}

/**
 * Follows the files on their way until the last is done.
 * @param app - the mounted creator
 * @param list - the checklist whose sheet was closed
 * @returns the way to stop: the sheet is open again and shows them itself
 */
export function followAfterClose(app: App, list: Checklist): () => void {
  const pending = new Set(list.rows().filter(isOnItsWay).map((row) => row.key));
  const keeper = keeperOf(app);
  const stop = list.subscribe(() => {
    // Not done yet, or left waiting because the quiz was closed or a game began: they go on when it is back.
    if (list.isBusy() || app.current?.quiz.id !== list.quizId) return;
    const rows = list.rows();
    if (rows.some(isOnItsWay)) return;
    stop();
    if (!keeper.isPlaying()) report(app, rows.filter((row) => pending.has(row.key)));
    // The line's button goes with the last file: the focus moves on to Play first, which the drawing keeps.
    const isAllIn = rows.every(({ state }) => state.kind === "filled");
    if (isAllIn && document.activeElement?.matches("[data-wanted-add]") === true) app.host.querySelector<HTMLElement>('[data-focus="play"]')?.focus();
    keeper.redraw();
  });
  return stop;
}
