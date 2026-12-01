import { isOpenAnswer, openReveal } from "@simeonts/quizzard-quiz-core/play";
import { h } from "../h.ts";
import type { SlideView, StageAnswer } from "../registry.ts";

/**
 * A written answer on the slide: a line to write on; at the reveal the right answer under its heading.
 * @param text - the right answer in words; "" shows the "no answer" word
 * @param view - how the slide is shown
 */
export function writtenPart(text: string, { reveal, labels }: SlideView): HTMLElement {
  if (!reveal) return h("div", { class: "quiz-slide-open" }, h("span", { class: "quiz-slide-line" }));
  return h("div", { class: "quiz-slide-open", "data-revealed": "" }, h("span", { class: "quiz-slide-kicker" }, labels.answer), h("span", { class: "quiz-slide-right" }, text.trim() === "" ? labels.emptyAnswer : text));
}

/** Answer type `open` on the slide: a line to write on; at the reveal the answer. */
export const openAnswerSlide: StageAnswer = {
  id: "open",
  text: openReveal,
  parts: { slide: (answer, view) => writtenPart(isOpenAnswer(answer) ? answer.text : "", view) },
};
