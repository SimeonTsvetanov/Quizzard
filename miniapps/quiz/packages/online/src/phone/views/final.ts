// The answer is final (SPEC O3, O5, B4; mock-ups P5, P5b): the room locked the question or its clock ran out — the team's
// answer that counts, in a card under a calm sign; or the room refused the last change as late — the saved answer
// that counts and the change that did not arrive in time. Read only; the reveal follows (revealed.ts).
import { h, icon, type PhoneIcon } from "../dom.ts";
import type { FinalView } from "../states.ts";
import { givenWords } from "../pads/words.ts";
import type { Screen } from "../screen.ts";
import type { ViewContext } from "./context.ts";
import { type ViewParts, title } from "./frame.ts";

/** The sign over the screen: late, the clock ran out, or the quizmaster closed the question. */
function signOf(final: FinalView): PhoneIcon {
  if (final.late !== null) return "wrong";
  return final.byTime ? "timeUp" : "closed";
}

/** One answer of the card: its label and its words. */
function answerRow(label: string, words: string): HTMLElement {
  return h("div", { class: "join-answer" }, h("dt", {}, label), h("dd", {}, words));
}

/**
 * Builds the screen of a final answer.
 * @param context - the page's words and state
 * @param screen - the final screen: its question and how the answer became final
 */
export function finalView(context: ViewContext, screen: Extract<Screen, { kind: "final" }>): ViewParts {
  const { say, page } = context;
  const { question, final } = screen;
  const own = givenWords(final.own, question, say);
  const isLate = final.late !== null;
  const sign = h("span", { class: "join-sign" }, icon(signOf(final), 40));
  sign.toggleAttribute("data-warn", isLate);
  const heading = isLate ? say("final.lateTitle") : say(final.byTime ? "final.time" : "final.closed");
  const rows = final.late === null ? [answerRow(say("pad.label"), own)] : [answerRow(say("final.saved"), own), answerRow(say("final.notInTime"), givenWords(final.late.given, question, say))];
  const card = h("div", { class: "join-result" }, h("dl", { class: "join-answers" }, ...rows));
  const { picture } = page().model;
  return {
    top: picture === null ? { kind: "brand" } : { kind: "team", name: picture.name, hero: picture.hero },
    centre: true,
    body: [sign, title(heading), h("p", { class: "join-text" }, say(isLate ? "final.lateText" : "final.text")), card],
    actions: [],
  };
}
