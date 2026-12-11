// Why a question is "Not finished", in words (audit 2026-12-11, A-10: the flag never said why — a multiple-choice
// question with no right option looked done). The card's flag carries it as its tooltip and its spoken name; the
// editor says it in a line at the top of the form that follows every edit — once the question has a text or a file,
// and empty again once nothing is missing.
import { type MissingPart, type Question, isComplete, missingParts } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { placeOf } from "./question-moves.ts";

/**
 * "Not finished: no option is marked right." — or `""` when the question is finished (or of a kind this version
 * cannot say more about: then the flag says "Not finished" alone).
 * @param app - gives the translator and the registries
 * @param question - the question
 */
export function missingText(app: App, question: Question): string {
  if (isComplete(question, app.env.registries)) return "";
  const parts = missingParts(question).map((part: MissingPart) => app.t(`missing.${part}`));
  return parts.length === 0 ? app.t("question.unfinished") : app.t("missing.line", { parts: parts.join(app.t("missing.and")) });
}

/**
 * The editor's line of what is missing, and the way to say it again after an edit.
 * @param app - the mounted creator
 * @param questionId - the question on show
 */
export function missingNote(app: App, questionId: string): { readonly element: HTMLElement; update(): void } {
  const element = h("p", { class: "quiz-hint quiz-missing", role: "status", "data-missing": "" });
  const update = (): void => {
    const place = placeOf(app, questionId);
    // A question not begun (no text, no file) is not told off: the line starts once there is something to finish.
    const isBegun = place !== undefined && (place.question.prompt.trim() !== "" || place.question.media !== undefined);
    const text = place && isBegun ? missingText(app, place.question) : "";
    if (element.textContent !== text) element.textContent = text;
  };
  update();
  return { element, update };
}
