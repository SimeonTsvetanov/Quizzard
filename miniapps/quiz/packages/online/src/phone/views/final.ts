// The answer is final (SPEC O3, O5, B4; mock-ups P5, P5b): the room locked the question or its clock ran out — the team's
// answer that counts, in a card under a calm sign; or the room refused the last change as late — the saved answer
// that counts and the change that did not arrive in time. On a screen of several questions (PLAN ON-06c) every question
// gets its own card, under its number and words. Read only; the reveal follows (revealed.ts).
import { h, icon, type PhoneIcon } from "../dom.ts";
import type { FinalAnswer, FinalView } from "../states.ts";
import { givenWords } from "../pads/words.ts";
import type { Screen } from "../screen.ts";
import type { ViewContext } from "./context.ts";
import { type Say, type ViewParts, title } from "./frame.ts";
import { questionRow } from "./rows.ts";

/** The sign over the screen: late, the clock ran out, or the quizmaster closed the question. */
function signOf(final: FinalView, isLate: boolean): PhoneIcon {
  if (isLate) return "wrong";
  return final.byTime ? "timeUp" : "closed";
}

/** One answer of the card: its label and its words. */
function answerRow(label: string, words: string): HTMLElement {
  return h("div", { class: "join-answer" }, h("dt", {}, label), h("dd", {}, words));
}

/** The answers of one question's card: the answer that counts, and a late change beside it. */
function answerList(answer: FinalAnswer, say: Say): HTMLElement {
  const { question, own, late } = answer;
  const words = givenWords(own, question, say);
  const rows = late === null ? [answerRow(say("pad.label"), words)] : [answerRow(say("final.saved"), words), answerRow(say("final.notInTime"), givenWords(late.given, question, say))];
  return h("dl", { class: "join-answers" }, ...rows);
}

/** The heading and the line under it: late, the time ran out, or closed — of one question, or several. */
function wordsOf(say: Say, final: FinalView, options: { readonly isLate: boolean; readonly isSeveral: boolean }): { readonly heading: string; readonly text: string } {
  if (options.isLate) return { heading: say("final.lateTitle"), text: say("final.lateText") };
  const text = say(options.isSeveral ? "final.textMany" : "final.text");
  if (final.byTime) return { heading: say("final.time"), text };
  return { heading: say(options.isSeveral ? "final.closedMany" : "final.closed"), text };
}

/**
 * Builds the screen of a final answer, or of the final answers of a screen of several questions.
 * @param context - the page's words and state
 * @param screen - the final screen: each question's answer and how they became final
 */
export function finalView(context: ViewContext, screen: Extract<Screen, { kind: "final" }>): ViewParts {
  const { say, page } = context;
  const { final } = screen;
  const isLate = final.answers.some((answer) => answer.late !== null);
  const isSeveral = final.answers.length > 1;
  const sign = h("span", { class: "join-sign" }, icon(signOf(final, isLate), 40));
  sign.toggleAttribute("data-warn", isLate);
  const { heading, text } = wordsOf(say, final, { isLate, isSeveral });
  const cards = isSeveral
    ? [h("ol", { class: "join-pyramid" }, ...final.answers.map((answer) => questionRow(answer.question, h("div", { class: "join-result join-result--compact" }, answerList(answer, say)))))]
    : final.answers.map((answer) => h("div", { class: "join-result" }, answerList(answer, say)));
  const { picture } = page().model;
  return {
    top: picture === null ? { kind: "brand" } : { kind: "team", name: picture.name, hero: picture.hero },
    centre: !isSeveral,
    body: [sign, title(heading), h("p", { class: "join-text" }, text), ...cards],
    actions: [],
  };
}
