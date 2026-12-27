// Which arrangement a quiz is made in: the workspace on a window with room for it, the phone's steps quiz → round →
// question on a narrower one (WORKSPACE.md §3, §5) — and what happens when the window changes between the two: the same
// thing stays open, and Back walks up from it.
import { type Quiz, findQuestion } from "@simeonts/quizzard-quiz-core";
import { DESK_QUERY, isDesk, isDeskRoute } from "../app/room.ts";
import type { App } from "../app/state.ts";
import { isWide } from "./common.ts";
import { isHeld } from "./held.ts";
import { workspaceScreen } from "./workspace/index.ts";

/** Draws a screen of a quiz. */
type Screen = (app: App, quiz: Quiz) => HTMLElement;

/**
 * After the workspace: what it showed took one history entry, the phone's steps have one each. The quiz and — on a phone,
 * where a round is a page — its round are laid under the screen on show, so Back walks up as if it had been opened by steps.
 */
function layStepsUnder(app: App, quiz: Quiz): void {
  app.view.isLeavingDesk = false;
  const { route, nav } = app;
  // Deeper entries are the steps themselves, from before the window was made wider.
  if (!isDeskRoute(route) || route.screen === "quiz" || nav.depth() !== 1) return;
  const round = route.screen === "editor" ? findQuestion(quiz, route.question)?.round.id : undefined;
  if (route.screen === "round" && isWide()) return;
  nav.replace({ screen: "quiz", quiz: quiz.id });
  if (round !== undefined && !isWide()) nav.push({ screen: "round", quiz: quiz.id, round });
  nav.push(route);
}

/** The creators whose window is watched already. */
const watched = new WeakSet<App>();

/** The text field with the focus and its caret, to find both again in the other arrangement. */
function caret(): { readonly focus: string | undefined; restore(): void } {
  const at = document.activeElement;
  const hook = at instanceof HTMLElement ? at.closest("[data-focus]")?.getAttribute("data-focus") : null;
  if (hook == null) return { focus: undefined, restore: () => undefined };
  const { selectionStart, selectionEnd } = at instanceof HTMLTextAreaElement ? at : { selectionStart: null, selectionEnd: null };
  return {
    focus: `[data-focus="${CSS.escape(hook)}"]`,
    restore() {
      const now = document.activeElement;
      if (now instanceof HTMLTextAreaElement && selectionStart !== null) now.setSelectionRange(selectionStart, selectionEnd);
    },
  };
}

/** While an open window holds the old arrangement, how often it is asked whether it still does, in ms. */
const HELD_CHECK_MS = 300;

/**
 * Draws the same thing in the other arrangement when the window crosses the width between them — a tablet that is turned. An
 * open window of the creator, or a file being worked on, would go with the old screen and what was typed there with it:
 * the change waits until that is over.
 */
function watchRoom(app: App): void {
  if (watched.has(app)) return;
  watched.add(app);
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const arrange = (): void => {
    clearTimeout(waiting);
    if (app.signal.aborted || !isDeskRoute(app.route) || app.current === null || (app.view.workspace !== null) === isDesk()) return;
    if (isHeld(app)) {
      waiting = setTimeout(arrange, HELD_CHECK_MS);
      return;
    }
    const at = caret();
    app.draw(at.focus);
    at.restore();
  };
  matchMedia(DESK_QUERY).addEventListener("change", arrange, { signal: app.signal });
}

/**
 * A screen of the phone's steps that gives its place to the workspace on a window with room for it.
 * @param narrow - the screen of the steps
 */
export function arranged(narrow: Screen): Screen {
  return (app, quiz) => {
    watchRoom(app);
    if (isDesk()) return workspaceScreen(app, quiz);
    if (app.view.isLeavingDesk) layStepsUnder(app, quiz);
    return narrow(app, quiz);
  };
}
