// The reveal on the phone (SPEC O4, O6, §4b "after the reveal the phone shows this question's points only"; mock-ups
// P6a–P6c): the question, then a card — right or wrong (colour and a word), or still waiting for the quizmaster's mark —
// with the right answer, the team's own and this question's points; when the host's game gives the points with the
// round's score, it says so. The card is a live region: a mark that comes later changes it in place. It stays until the
// next question.
import type { PhoneQuestion, Result } from "@simeonts/quizzard-quiz-online-core";
import { h, icon, type PhoneIcon } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import { givenWords, pointsWords } from "../pads/words.ts";
import type { Screen } from "../screen.ts";
import type { ViewContext } from "./context.ts";
import type { Say, ViewParts } from "./frame.ts";

/** The verdict's mark and words per mark. */
const VERDICTS: Readonly<Record<Result["mark"], { readonly mark: PhoneIcon; readonly words: PhoneTextKey; readonly tone: string }>> = {
  right: { mark: "right", words: "result.right", tone: "right" },
  wrong: { mark: "wrong", words: "result.wrong", tone: "wrong" },
  wait: { mark: "waiting", words: "result.wait", tone: "waiting" },
};

/** The line of the question's points: "+1", "0", or when they come. */
function pointsLine(result: Result, say: Say, lang: string): HTMLElement {
  if (result.mark === "wait") return h("p", { class: "join-points" }, say("result.pointsLater"));
  if (result.points === null) return h("p", { class: "join-points" }, say("result.pointsRound"));
  return h("p", { class: "join-points" }, say("result.points"), h("strong", {}, pointsWords(result.points, lang)));
}

/** The card's content for a result. */
function cardParts(result: Result, question: PhoneQuestion | null, say: Say, lang: string): readonly Node[] {
  const verdict = VERDICTS[result.mark];
  const answers = h("dl", { class: "join-answers" },
    h("div", { class: "join-answer" }, h("dt", {}, say("result.rightAnswer")), h("dd", {}, result.right)),
    h("div", { class: "join-answer" }, h("dt", {}, say("pad.label")), h("dd", {}, givenWords(result.own, question, say))));
  return [h("p", { class: "join-verdict" }, icon(verdict.mark, 28), say(verdict.words)), answers, pointsLine(result, say, lang)];
}

/**
 * Builds the reveal's screen.
 * @param context - the page's words, state and language
 * @param screen - the revealed screen: the result and its question when the phone was shown it
 */
export function revealedView(context: ViewContext, screen: Extract<Screen, { kind: "revealed" }>): ViewParts {
  const { say, page, lang } = context;
  const { question } = screen.revealed;
  const card = h("section", { class: "join-result", "aria-label": say("result.label"), "aria-live": "polite" });
  let drawn = "";
  const draw = (result: Result): void => {
    // Only a changed result is written: the region speaks once per mark, not at every frame of the room.
    const key = JSON.stringify(result);
    if (key === drawn) return;
    drawn = key;
    card.dataset["verdict"] = VERDICTS[result.mark].tone;
    card.replaceChildren(...cardParts(result, question, say, lang));
  };
  draw(screen.revealed.result);
  // Without its question (the phone came back after it was asked), the screen's heading is "Result".
  const head = question === null
    ? [h("h1", { class: "join-q-text", tabindex: "-1" }, say("result.label"))]
    : [h("p", { class: "join-q-meta" }, say("question.where", { no: question.no, of: question.of })), h("h1", { class: "join-q-text", tabindex: "-1" }, question.text)];
  const { picture } = page().model;
  return {
    top: picture === null ? { kind: "brand" } : { kind: "team", name: picture.name, hero: picture.hero },
    centre: false,
    body: [...head, card],
    actions: [],
    update: (next) => { if (next.kind === "revealed") draw(next.revealed.result); },
  };
}
