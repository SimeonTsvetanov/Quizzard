// A question of a screen of several (PLAN ON-06c; mock-ups P4f, P5, P6): its number on the round's gold, its words, and
// under them what the screen shows of it — the final answer's card, or its result. The question screen builds its rows
// with their fields (pads/pyramid.ts); the final and revealed screens with this.
import type { PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { h } from "../dom.ts";

/**
 * Creates the row of one question of a screen of several: the Golden pyramid's number (the answers it asks for), the
 * question's words as an `h2`, and the content under them.
 * @param question - the question; `null` when the phone was not shown it (the content stands alone)
 * @param content - what goes under the words
 */
export function questionRow(question: PhoneQuestion | null, content: HTMLElement): HTMLLIElement {
  if (question === null) return h("li", { class: "join-pyramid-q" }, content);
  const badge = h("span", { class: "join-pyramid-n", "aria-hidden": "true" }, String(question.asks ?? question.no));
  return h("li", { class: "join-pyramid-q" }, badge, h("h2", { class: "join-pyramid-text" }, question.text), content);
}
