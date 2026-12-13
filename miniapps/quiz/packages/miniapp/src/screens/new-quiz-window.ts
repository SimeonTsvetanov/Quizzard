// The "New quiz" window (DECISIONS 2026-12-13; forge design → guided-start): a sheet on a phone, a card in the middle of
// a wide screen, one question per step asked by the wizard (new-quiz-steps.ts). Step 1, the name and the language:
// Create stores the quiz with a standard "Round 1". Step 2, the kind of its first round: a tap keeps that round or puts
// a special one in its place, and the round opens — for the first quiz made by hand on this device a standard round
// opens its first question in the editor's simple form (editor-guide.ts). Each step has a history entry of the tool's
// own (the library again, one deeper, marked as the window's), so Back goes one step back; the screen that follows takes
// the window's first entry, so Back from it is the library. Closed before Create, the window makes nothing and gives the
// focus back to "New quiz"; closed after it — or while Create is being written — the quiz's page opens. Loaded with the
// first press; its state and shared moves: new-quiz-run.ts.
import { quizLang } from "@simeonts/quizzard-quiz-core";
import { LIBRARY, WINDOW_KEY } from "../app/routes.ts";
import type { App } from "../app/state.ts";
import { quizWords } from "../i18n/translate.ts";
import type { RoundKindUi } from "../round-kinds-ui.ts";
import { startGuidedQuestion } from "./editor-guide.ts";
import { chooseFirstKind, chosenName, createQuiz, freeName, keepChoice, openCreated } from "./new-quiz.ts";
import { type Run, afterWrite, choiceOf, createRun, end, quizPage, release, show, stepBack } from "./new-quiz-run.ts";
import { pendingStepBack } from "./new-quiz-step-back.ts";
import { type NameStep, kindStep, nameStep } from "./new-quiz-steps.ts";
import { openRound } from "./round-moves.ts";
import { claimGuidedStart } from "./tips.ts";

/** The person closed the window (✕, Cancel, Escape, a tap outside), Create's write settled: nothing made, or the quiz's page. */
function closedByPerson(run: Run): void {
  const { app, quiz } = run;
  if (quiz === null) {
    // A Back taken while the write was on its way has left the window's entry already.
    if (app.nav.depth() > run.baseDepth) stepBack(run, () => { release(run); });
    else release(run);
    return;
  }
  if (run.step === "kind") {
    stepBack(run, () => { quizPage(run, quiz, "replace"); });
    return;
  }
  keepChoice(app, quiz.id, choiceOf(run));
  quizPage(run, quiz, app.nav.depth() > run.baseDepth ? "replace" : "push");
}

/** Back from step 1, Create's write settled: its entry is gone already — nothing to step over. */
function backFromName(run: Run): void {
  const { app, quiz } = run;
  if (quiz === null) {
    release(run);
    return;
  }
  keepChoice(app, quiz.id, choiceOf(run));
  quizPage(run, quiz, "push");
}

/** Step 2's choice: the round is made at once; then its page — or, guided, its first question — takes the window's first entry. */
function pick(run: Run, kind: RoundKindUi): void {
  const { app, quiz, words } = run;
  const blank = quiz?.rounds[0];
  if (!run.isOpen || !quiz || !blank || !words) return;
  const round = chooseFirstKind(app, { kind, blank, words });
  if (!round) return;
  end(run);
  // Had once either way: a special round opens ready to fill, and the guide is over (forge guided-start §5).
  const isStandard = kind.fixed === undefined;
  const isGuided = claimGuidedStart(app) && isStandard;
  app.view.lastRound = round.id;
  stepBack(run, () => {
    app.nav.replace({ screen: "quiz", quiz: quiz.id });
    if (isGuided) startGuidedQuestion(app, round.id);
    else openRound(app, round.id, isStandard ? "[data-add-question]" : undefined);
  });
}

/** Step 2: the first round's kind. */
function showKinds(run: Run): void {
  show(run, kindStep(run.app, { pick: (kind) => { pick(run, kind); }, back: () => { run.app.nav.back(); } }));
  run.step = "kind";
  run.dialog.setAttribute("data-step", run.step);
}

/**
 * Makes step 2 ready: the quiz stored (Create, once) and open, what step 1 says kept, the quiz's words loaded.
 * @returns `false` when the quiz could not be stored or opened (a toast said so) or the window closed meanwhile
 */
async function prepare(run: Run): Promise<boolean> {
  const { app } = run;
  const words = quizWords(run.language, app.lang); // loaded beside the write
  if (run.quiz === null) {
    run.writing = createQuiz(app, choiceOf(run)).then((quiz) => {
      run.quiz = quiz;
      run.writing = null;
    });
    await run.writing;
  }
  const { quiz } = run;
  if (quiz === null || !run.isOpen || !(await openCreated(app, quiz))) return false;
  keepChoice(app, quiz.id, choiceOf(run));
  run.words = await words;
  return true;
}

/** Step 1's main button: Create (or, after Back, Next) — step 2 follows on an entry of its own. */
async function submitName(run: Run, step: NameStep): Promise<void> {
  run.name = chosenName(step.name.value, run.defaultName);
  run.language = quizLang(step.language.value);
  // Off, but it keeps the focus (a disabled button would drop it to the page).
  step.primary.setAttribute("aria-disabled", "true");
  const isReady = await prepare(run);
  step.primary.removeAttribute("aria-disabled");
  // Closed or gone back meanwhile (Escape, Back): this step is not on show any more.
  if (!isReady || !run.isOpen || !step.form.isConnected) return;
  run.app.nav.push(LIBRARY, { [WINDOW_KEY]: run.baseDepth });
  showKinds(run);
}

/** Step 1: the name and the language, as last typed. */
function showName(run: Run): void {
  const step = nameStep(run.app, { name: run.name, language: run.language, isCreated: run.quiz !== null });
  step.form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (step.primary.getAttribute("aria-disabled") !== "true") void submitName(run, step);
  });
  step.cancel?.addEventListener("click", () => { run.dialog.close(); });
  // What is typed is kept when the window closes from here (the quiz exists): nothing typed is lost.
  step.name.addEventListener("input", () => { run.name = chosenName(step.name.value, run.defaultName); });
  step.language.addEventListener("change", () => { run.language = quizLang(step.language.value); });
  show(run, step);
  run.step = "name";
  run.dialog.setAttribute("data-step", run.step);
}

/** Forward from step 1 to step 2: what step 1 says is kept first, as its Next does. */
async function forward(run: Run): Promise<void> {
  if (!(await prepare(run)) || !run.isOpen || run.app.nav.depth() <= run.baseDepth + 1) return;
  showKinds(run);
}

/** A Back or Forward while the window is open: one step back or forward; Back from step 1 closes it. */
function traverse(run: Run): void {
  const depth = run.app.nav.depth();
  if (depth > run.baseDepth + 1 && run.quiz !== null) {
    void forward(run);
  } else if (depth === run.baseDepth + 1) {
    showName(run);
  } else if (depth <= run.baseDepth) {
    end(run);
    afterWrite(run, () => { backFromName(run); });
  }
}

/** A click outside the window's box (on the backdrop): one on its own padding or between its parts is inside. */
function isOutside(dialog: HTMLElement, event: MouseEvent): boolean {
  const box = dialog.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}

/** Wires the ways out: ✕, a tap outside, Escape (the dialog's own close). */
function listen(run: Run): void {
  const { app, dialog } = run;
  run.closeButton.addEventListener("click", () => { dialog.close(); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog && isOutside(dialog, event)) dialog.close(); });
  dialog.addEventListener("close", () => {
    dialog.remove();
    const isByPerson = run.isOpen;
    run.isOpen = false;
    afterWrite(run, () => {
      if (isByPerson) closedByPerson(run);
      if (run.quiz === null && (document.activeElement === document.body || document.activeElement === null)) app.host.querySelector<HTMLElement>("[data-new-quiz]")?.focus();
    });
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
  const run = createRun(app, { defaultName: freeName(app.t("library.newName"), lines.map((line) => line.name)), traverse });
  listen(run);
  app.view.holdTraverse = run.hold;
  app.nav.push(LIBRARY, { [WINDOW_KEY]: run.baseDepth });
  app.host.append(run.dialog);
  run.dialog.showModal();
  showName(run);
}
