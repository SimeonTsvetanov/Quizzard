// The guided start's last step (DECISIONS 2026-12-13; forge design → guided-start §5): the first question of the first
// quiz made by hand on this device, in the real editor's simple form — the wizard asks for a question and its answer
// at the top, the kind, the question and its answer are on show, and everything else waits folded under "More
// settings". One "Done" in the bar (no "Add another") and a quiet "Skip for now" beside the title; either ends the guide, which never comes back
// for this question nor for the next quiz (storage/tips.ts `start`, until "Show the tips again"). However step 3 is left,
// a question still blank goes.
import { type Question, addQuestion, canPlay, deleteQuestion } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { up } from "./common.ts";
import { guideHeading } from "./guide-heading.ts";
import { edit, placeOf } from "./question-moves.ts";

/** The question the guide opened, as it was made: Skip removes it while it is still exactly that (nothing typed). */
export interface GuidedQuestion {
  readonly question: string;
  readonly blank: Question;
  /** The editor visit that shows it simple: taken by its first draw, so a later visit gets the full editor. */
  route: App["route"] | null;
  /** "More settings" is open (kept over the redraws a kind or answer type change makes). */
  isMoreOpen: boolean;
}

/**
 * Adds the round's first question and opens it in the editor's simple form, on a new history entry (Back: the quiz).
 * @param app - the mounted creator, the new quiz open
 * @param roundId - its standard round
 */
export function startGuidedQuestion(app: App, roundId: string): void {
  const quiz = app.current?.quiz;
  if (!quiz) return;
  const next = addQuestion(quiz, roundId, {}, app.env);
  const added = next.rounds.find((round) => round.id === roundId)?.questions.at(-1);
  if (!added || !app.change(next)) return;
  app.view.lastRound = roundId;
  app.view.guided = { question: added.id, blank: added, route: null, isMoreOpen: false };
  edit(app, added.id, "push", '[data-focus="prompt"]');
}

/**
 * Tells whether the editor of this question is drawn in the simple form: on the visit the guide opened, over its redraws.
 * @param app - the mounted creator, on the editor
 * @param questionId - the question on show
 */
export function isGuided(app: App, questionId: string): boolean {
  const guided = app.view.guided;
  if (guided?.question !== questionId) return false;
  guided.route ??= app.route;
  if (guided.route === app.route) return true;
  app.view.guided = null;
  return false;
}

/**
 * The wizard's heading at the top of the simple form: a question and its answer are enough to play.
 * @param app - the mounted creator
 */
export function guidedHeading(app: App): HTMLElement {
  return guideHeading({ text: app.t("tips.editor"), id: "quiz-guide-question" });
}

/**
 * "More settings": the rest of the form, folded, in its usual order.
 * @param app - the mounted creator
 * @param parts - time and points, music, explanation, the answer's file, the host's note, the question's end
 */
export function moreSettings(app: App, parts: readonly (HTMLElement | null)[]): HTMLElement {
  const fold = h("details", { class: "quiz-form-more", "data-more-settings": "" },
    h("summary", { class: "quiz-settings-summary" }, icon("settings", 20), h("span", { class: "quiz-settings-name" }, app.t("guide.more"))),
    h("div", { class: "quiz-form-more-body" }, ...parts.filter((part) => part !== null)));
  fold.open = app.view.guided?.isMoreOpen === true;
  fold.addEventListener("toggle", () => { if (app.view.guided) app.view.guided.isMoreOpen = fold.open; });
  return fold;
}

/**
 * The simple form's "Done": the guide ends, and the quiz's page says once that it is ready to play (quiz.ts).
 * @param app - the mounted creator
 */
export function finishGuide(app: App): void {
  const quiz = app.current?.quiz;
  app.view.guided = null;
  if (quiz && canPlay(quiz, app.env.registries)) app.view.handOver = quiz.id;
  up(app);
}

/**
 * "Skip for now": the guide ends and the quiz's page shows its round empty (the question goes: {@link leftGuide}).
 * @param app - the mounted creator
 */
export function skipButton(app: App): HTMLButtonElement {
  const skip = h("button", { type: "button", class: "quiz-guide-skip", "data-guide-skip": "" }, app.t("guide.skip"));
  skip.addEventListener("click", () => {
    app.view.guided = null;
    up(app);
  });
  return skip;
}

/**
 * What leaving the simple form does, whichever way — Done, Skip, its back link, the browser's Back, leaving the tool:
 * the question goes while it is still the blank one it was made as. Run by the editor's cleanup, which a redraw of the
 * same visit runs too: then the question stays.
 * @param app - the mounted creator, on the guided question's editor
 * @param guided - the guide's question, as it was when the editor was drawn
 */
export function leftGuide(app: App, guided: GuidedQuestion): void {
  if (app.route === guided.route && !app.signal.aborted) return;
  const now = placeOf(app, guided.question);
  if (now && JSON.stringify(now.question) === JSON.stringify(guided.blank)) app.change(deleteQuestion(now.quiz, now.question.id, app.env.registries));
}
