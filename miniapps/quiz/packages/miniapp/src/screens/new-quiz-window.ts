// The "New quiz" window (DECISIONS 2026-12-13; forge design → guided-start): a sheet on a phone, a card in the middle of
// a wide screen, one question per step asked by the wizard (new-quiz-steps.ts). Step 1, the name and the language:
// Create makes and stores the quiz. Step 2, the kind of its first round: a tap adds it and the round opens — for the
// first quiz made by hand on this device a standard round opens its first question in the editor's simple form
// (editor-guide.ts). Each step has a history entry of the tool's own (the library again, one deeper), so Back goes one
// step back; the screen that follows takes the window's first entry, so Back from it is the library. Closed before
// Create, the window makes nothing and gives the focus back to "New quiz"; closed after it, the quiz keeps a standard
// "Round 1" and its page opens. Loaded with the first press.
import { type Quiz, type QuizLang, quizLang } from "@simeonts/quizzard-quiz-core";
import { LIBRARY, type Route } from "../app/routes.ts";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import type { RoundKindUi } from "../round-kinds-ui.ts";
import { startGuidedQuestion } from "./editor-guide.ts";
import { chosenName, createQuiz, ensureFirstRound, freeName, keepChoice } from "./new-quiz.ts";
import { pendingStepBack, stepBackThen } from "./new-quiz-step-back.ts";
import { type NameStep, type StepView, kindStep, nameStep } from "./new-quiz-steps.ts";
import { addKindRound } from "./round-chooser.ts";
import { openRound } from "./round-moves.ts";
import { claimGuidedStart } from "./tips.ts";

/** One open window. */
interface Run {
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
  /** The quiz Create made; `null` before. */
  quiz: Quiz | null;
  /** The window takes Back and Forward; `false` once it has ended. */
  isOpen: boolean;
  /** Runs when the window's own step back lands. */
  afterStep: (() => void) | null;
  /** Takes the traversals while the window lives (`app.view.holdTraverse`). */
  readonly hold: () => boolean;
}

/** Shows a step: its heading beside ✕, its content under them, the focus on its field or first choice. */
function show(run: Run, view: StepView): void {
  run.head.replaceChildren(view.heading, run.closeButton);
  run.dialog.replaceChildren(run.head, view.body);
  view.focus.focus();
  if (view.focus instanceof HTMLInputElement) view.focus.select();
}

/** Steps back over the window's newest entry; `next` runs when the step has landed. */
function stepBack(run: Run, next: () => void): void {
  run.afterStep = stepBackThen(run.app, () => {
    run.afterStep = null;
    next();
  });
}

/** The quiz's page, the focus on its first round's card. */
function quizPage(run: Run, mode: "push" | "replace"): void {
  const { app } = run;
  const round = ensureFirstRound(app);
  claimGuidedStart(app); // closed before its round was chosen: the guide counts as skipped
  if (round) app.view.lastRound = round.id;
  const route: Route = { screen: "quiz", quiz: app.current?.quiz.id ?? "" };
  app.go(route, mode, round ? `[data-focus="round:${round.id}"]` : null);
}

/** Ends the window from the code (a step's own way on): it closes, and its close is not taken for the person's. */
function end(run: Run): void {
  run.isOpen = false;
  if (run.dialog.open) run.dialog.close();
}

/** The person closed the window (✕, Cancel, Escape, a tap outside): nothing made before Create; else the quiz's page. */
function closedByPerson(run: Run): void {
  const { app } = run;
  if (run.quiz === null) {
    stepBack(run, () => { if (app.view.holdTraverse === run.hold) app.view.holdTraverse = null; });
    return;
  }
  if (run.step === "name") {
    keepChoice(app, { name: run.name, language: run.language });
    quizPage(run, "replace");
  } else {
    stepBack(run, () => { quizPage(run, "replace"); });
  }
}

/** Step 2's choice: the round is added; then its page — or, guided, its first question — takes the window's first entry. */
async function pick(run: Run, kind: RoundKindUi): Promise<void> {
  const { app } = run;
  const round = await addKindRound(app, kind);
  const quiz = app.current?.quiz;
  if (!round || !quiz || !run.isOpen) return;
  end(run);
  // Had once either way: a special round opens ready to fill, and the guide is over (forge guided-start §5).
  const isGuided = claimGuidedStart(app) && kind.fixed === undefined;
  app.view.lastRound = round.id;
  stepBack(run, () => {
    app.nav.replace({ screen: "quiz", quiz: quiz.id });
    if (isGuided) startGuidedQuestion(app, round.id);
    else openRound(app, round.id, kind.fixed === undefined ? "[data-add-question]" : undefined);
  });
}

/** Step 2: the first round's kind. */
function showKinds(run: Run): void {
  show(run, kindStep(run.app, { pick: (kind) => { void pick(run, kind); }, back: () => { run.app.nav.back(); } }));
  run.step = "kind";
  run.dialog.setAttribute("data-step", run.step);
}

/** Step 1's main button: Create (or, after Back, Next) — the quiz is made or changed, then step 2 on an entry of its own. */
async function submitName(run: Run, step: NameStep): Promise<void> {
  const { app } = run;
  run.name = chosenName(step.name.value, run.defaultName);
  run.language = quizLang(step.language.value);
  if (run.quiz === null) {
    step.primary.disabled = true;
    run.quiz = await createQuiz(app, { name: run.name, language: run.language });
    step.primary.disabled = false;
    if (run.quiz === null || !run.isOpen) return;
  } else {
    keepChoice(app, { name: run.name, language: run.language });
  }
  app.nav.push(LIBRARY);
  showKinds(run);
}

/** Step 1: the name and the language. */
function showName(run: Run): void {
  const step = nameStep(run.app, { name: run.quiz === null ? run.name : run.quiz.name, language: run.language, isCreated: run.quiz !== null });
  step.form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!step.primary.disabled) void submitName(run, step);
  });
  step.cancel?.addEventListener("click", () => { run.dialog.close(); });
  // What is typed is kept when the window closes from here (the quiz exists): nothing typed is lost.
  step.name.addEventListener("input", () => { run.name = chosenName(step.name.value, run.defaultName); });
  step.language.addEventListener("change", () => { run.language = quizLang(step.language.value); });
  show(run, step);
  run.step = "name";
  run.dialog.setAttribute("data-step", run.step);
}

/** A Back or Forward while the window is open: one step back or forward; Back from step 1 closes it. */
function traverse(run: Run): void {
  const { app } = run;
  const depth = app.nav.depth();
  if (depth > run.baseDepth + 1 && run.quiz !== null) {
    showKinds(run);
  } else if (depth === run.baseDepth + 1) {
    showName(run);
  } else if (depth <= run.baseDepth) {
    // Back from step 1: its entry is gone already — nothing to step over.
    end(run);
    if (run.quiz === null) app.view.holdTraverse = null;
    else {
      keepChoice(app, { name: run.name, language: run.language });
      quizPage(run, "push");
    }
  }
}

/** Builds the window and its run. */
function createRun(app: App, defaultName: string): Run {
  const { t } = app;
  const closeButton = h("button", { type: "button", class: "quiz-icon-button", "aria-label": t("menu.close"), title: t("menu.close"), "data-sheet-close": "" }, icon("x"));
  const head = h("div", { class: "quiz-sheet-head quiz-new-quiz-head" });
  const dialog = h("dialog", { class: "quiz-sheet quiz-sheet--form", "aria-label": t("library.new"), "data-new-quiz-window": "" });
  const run: Run = {
    app, dialog, head, closeButton, defaultName, baseDepth: app.nav.depth(), name: defaultName, language: quizLang(app.lang), step: "name", quiz: null, isOpen: true, afterStep: null,
    hold: () => {
      if (run.afterStep) run.afterStep();
      else if (run.isOpen) traverse(run);
      else return false;
      return true;
    },
  };
  return run;
}

/** Wires the ways out: ✕, a tap outside, Escape (the dialog's own close). */
function listen(run: Run): void {
  const { app, dialog } = run;
  run.closeButton.addEventListener("click", () => { dialog.close(); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (run.isOpen) {
      run.isOpen = false;
      closedByPerson(run);
    }
    if (run.quiz === null && (document.activeElement === document.body || document.activeElement === null)) app.host.querySelector<HTMLElement>("[data-new-quiz]")?.focus();
  });
}

/**
 * Opens the "New quiz" window over the library.
 * @param app - the mounted creator, on its library
 */
export function openNewQuizWindow(app: App): void {
  const landing = pendingStepBack();
  if (landing !== null) {
    void landing.then(() => { if (!app.signal.aborted && app.route.screen === "library") openNewQuizWindow(app); });
    return;
  }
  if (app.host.querySelector("[data-new-quiz-window]") !== null) return; // a second press while it opens
  const lines = app.library === null || app.library === "error" ? [] : app.library;
  const run = createRun(app, freeName(app.t("library.newName"), lines.map((line) => line.name)));
  listen(run);
  app.view.holdTraverse = run.hold;
  app.nav.push(LIBRARY);
  app.host.append(run.dialog);
  run.dialog.showModal();
  showName(run);
}
