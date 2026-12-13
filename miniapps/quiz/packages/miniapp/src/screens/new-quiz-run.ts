// One open "New quiz" window (new-quiz-window.ts): what it holds between its steps, and the moves every step uses — show
// a step, step back over the window's own history entry, end the window, wait for Create's write, open the quiz's page.
import { type Quiz, type QuizLang, quizLang } from "@simeonts/quizzard-quiz-core";
import type { Route } from "../app/routes.ts";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { type NewQuizChoice, firstRound } from "./new-quiz.ts";
import { holdOpening, stepBackThen } from "./new-quiz-step-back.ts";
import type { StepView } from "./new-quiz-steps.ts";
import type { QuizWords } from "./round-chooser.ts";
import { claimGuidedStart } from "./tips.ts";

/** One open window. */
export interface Run {
  readonly app: App;
  readonly dialog: HTMLDialogElement;
  readonly head: HTMLElement;
  readonly closeButton: HTMLButtonElement;
  readonly defaultName: string;
  /** The depth of the library's entry under the window. */
  readonly baseDepth: number;
  /** The step on show. */
  step: "name" | "kind";
  /** What step 1 says (kept when step 2 is shown, so Back finds it as it was). */
  name: string;
  language: QuizLang;
  /** The quiz Create stored (with its "Round 1"); `null` before. */
  quiz: Quiz | null;
  /** Create's write while it is on its way: whatever closes the window waits for it, so no quiz is stored unseen. */
  writing: Promise<void> | null;
  /** The quiz's words, loaded before step 2 shows: a choice there never waits. */
  words: QuizWords | null;
  /** The window takes Back and Forward; `false` once it has ended. */
  isOpen: boolean;
  /** Runs when the window's own step back lands. */
  afterStep: (() => void) | null;
  /** Takes the traversals while the window lives (`app.view.holdTraverse`). */
  readonly hold: () => boolean;
}

/**
 * Builds the window's dialog and its run; `traverse` is what a Back or Forward does while it is open.
 * @param app - the mounted creator, on its library
 * @param options - the free default name and the traversal of the open window
 */
export function createRun(app: App, options: { readonly defaultName: string; readonly traverse: (run: Run) => void }): Run {
  const { t } = app;
  const closeButton = h("button", { type: "button", class: "quiz-icon-button", "aria-label": t("menu.close"), title: t("menu.close"), "data-sheet-close": "" }, icon("x"));
  const head = h("div", { class: "quiz-sheet-head quiz-new-quiz-head" });
  const dialog = h("dialog", { class: "quiz-sheet quiz-sheet--form", "aria-label": t("library.new"), "data-new-quiz-window": "" });
  const run: Run = {
    app, dialog, head, closeButton, defaultName: options.defaultName, baseDepth: app.nav.depth(), step: "name", name: options.defaultName, language: quizLang(app.lang),
    quiz: null, writing: null, words: null, isOpen: true, afterStep: null,
    hold: () => {
      if (run.afterStep) run.afterStep();
      else if (run.isOpen) options.traverse(run);
      else return false;
      return true;
    },
  };
  return run;
}

/**
 * Returns what step 1 says now.
 * @param run - the window
 */
export function choiceOf(run: Run): NewQuizChoice {
  return { name: run.name, language: run.language };
}

/**
 * Shows a step: its heading beside ✕, its content under them, the focus on its field or its question.
 * @param run - the window
 * @param view - the step as drawn
 */
export function show(run: Run, view: StepView): void {
  run.head.replaceChildren(view.heading, run.closeButton);
  run.dialog.replaceChildren(run.head, view.body);
  view.focus.focus();
  if (view.focus instanceof HTMLInputElement) view.focus.select();
}

/**
 * Steps back over the window's newest entry; `next` runs when the step has landed.
 * @param run - the window
 * @param next - what follows
 */
export function stepBack(run: Run, next: () => void): void {
  run.afterStep = stepBackThen(run.app, () => {
    run.afterStep = null;
    next();
  });
}

/**
 * Ends the window from the code (a step's own way on): it closes, and its close is not taken for the person's.
 * @param run - the window
 */
export function end(run: Run): void {
  run.isOpen = false;
  if (run.dialog.open) run.dialog.close();
}

/**
 * Gives the traversals back to the creator's screens (the window's hold is still in place).
 * @param run - the window, ended
 */
export function release(run: Run): void {
  if (run.app.view.holdTraverse === run.hold) run.app.view.holdTraverse = null;
}

/**
 * Runs `next` once Create's write, if one is on its way, has settled — and holds a new window back until then.
 * @param run - the window, ended
 * @param next - how it ends: with the quiz Create stored, or with none when the write failed
 */
export function afterWrite(run: Run, next: () => void): void {
  if (run.writing === null) next();
  else holdOpening(run.writing.then(next));
}

/**
 * Opens the quiz's page, the focus on its first round's card.
 * @param run - the window, ended
 * @param quiz - the quiz Create stored
 * @param mode - on the window's first entry (`replace`) or, when that is gone already, on a new one
 */
export function quizPage(run: Run, quiz: Quiz, mode: "push" | "replace"): void {
  const { app } = run;
  const round = firstRound(app);
  claimGuidedStart(app); // closed before its round was chosen: the guide counts as skipped
  if (round) app.view.lastRound = round.id;
  const route: Route = { screen: "quiz", quiz: quiz.id };
  app.go(route, mode, round ? `[data-focus="round:${round.id}"]` : null);
}
