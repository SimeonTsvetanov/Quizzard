// The reveal on the phone (SPEC O4, O6, §4b "after the reveal the phone shows this question's points only"; mock-ups
// P6a–P6c): the question, then a card — right or wrong (colour and a word), or still waiting for the quizmaster's mark —
// with the right answer, the team's own and this question's points; when the host's game gives the points with the
// round's score, it says so. On a screen of several questions (PLAN ON-06c) each question has its card, and a question
// whose result has not come yet waits in the words of P6c with the team's answer. Each card is a live region: a mark or
// a result that comes later changes it in place. It stays until the next question.
import type { Given, PhoneQuestion, Result } from "@simeonts/quizzard-quiz-online-core";
import { h, icon, type PhoneIcon } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import { givenWords, pointsWords } from "../pads/words.ts";
import type { Screen } from "../screen.ts";
import type { RevealedItem } from "../states.ts";
import type { ViewContext } from "./context.ts";
import type { Say, ViewParts } from "./frame.ts";
import { questionRow } from "./rows.ts";

/** The verdict's mark and words per mark. */
const VERDICTS: Readonly<Record<Result["mark"], { readonly mark: PhoneIcon; readonly words: PhoneTextKey; readonly tone: string }>> = {
  right: { mark: "right", words: "result.right", tone: "right" },
  wrong: { mark: "wrong", words: "result.wrong", tone: "wrong" },
  wait: { mark: "waiting", words: "result.wait", tone: "waiting" },
};

/** The line of the question's points: "+1", "0", or when they come. */
function pointsLine(result: Result | null, say: Say, lang: string): HTMLElement {
  if (result === null || result.mark === "wait") return h("p", { class: "join-points" }, say("result.pointsLater"));
  if (result.points === null) return h("p", { class: "join-points" }, say("result.pointsRound"));
  return h("p", { class: "join-points" }, say("result.points"), h("strong", {}, pointsWords(result.points, lang)));
}

/** One answer of the card: its label and its words. */
function answerRow(label: string, words: string): HTMLElement {
  return h("div", { class: "join-answer" }, h("dt", {}, label), h("dd", {}, words));
}

/** What a result card draws: the result once it came, the team's answer, and the right answer before the result. */
export interface CardItem {
  readonly result: Result | null;
  readonly own: Given | null;
  /** The right answer when the big screen shows it before the team's result came. */
  readonly right?: string;
}

/** The card's content: the verdict, the right answer once known, the team's own, the points. */
function cardParts(item: CardItem, question: PhoneQuestion | null, say: Say, lang: string): readonly Node[] {
  const { result } = item;
  const verdict = VERDICTS[result?.mark ?? "wait"];
  const right = result?.right ?? item.right;
  const own = answerRow(say("pad.label"), givenWords(item.own, question, say));
  const answers = h("dl", { class: "join-answers" }, ...(right === undefined ? [own] : [answerRow(say("result.rightAnswer"), right), own]));
  return [h("p", { class: "join-verdict" }, icon(verdict.mark, 28), say(verdict.words)), answers, pointsLine(result, say, lang)];
}

/**
 * Creates a card that draws one question's result and changes in place, speaking only when its result changed.
 * @param question - the question as the phone was shown it (its options' words), or `null`
 * @param context - the page's words and language
 * @param className - the card's class (`join-result`, or the compact one under a question of several)
 */
export function resultCard(question: PhoneQuestion | null, context: Pick<ViewContext, "say" | "lang">, className: string): { readonly card: HTMLElement; draw(item: CardItem): void } {
  const { say, lang } = context;
  const card = h("section", { class: className, "aria-label": say("result.label"), "aria-live": "polite" });
  let drawn = "";
  return {
    card,
    draw(item) {
      // Only a changed result is written: the region speaks once per mark, not at every frame of the room.
      const key = JSON.stringify([item.result, item.own, item.right ?? null]);
      if (key === drawn) return;
      drawn = key;
      card.dataset["verdict"] = VERDICTS[item.result?.mark ?? "wait"].tone;
      card.replaceChildren(...cardParts(item, question, say, lang));
    },
  };
}

/** The head of a reveal of one question: where it is and its words, or "Result" when the phone was not shown it. */
function headOf(question: PhoneQuestion | null, say: Say): readonly HTMLElement[] {
  if (question === null) return [h("h1", { class: "join-q-text", tabindex: "-1" }, say("result.label"))];
  return [h("p", { class: "join-q-meta" }, say("question.where", { no: question.no, of: question.of })), h("h1", { class: "join-q-text", tabindex: "-1" }, question.text)];
}

/**
 * Builds the reveal's screen: one question's card, or a card under each question of a screen of several.
 * @param context - the page's words, state and language
 * @param screen - the revealed screen: an item per question, its result once it came
 */
export function revealedView(context: ViewContext, screen: Extract<Screen, { kind: "revealed" }>): ViewParts {
  const { say, page } = context;
  const { items } = screen.revealed;
  const isSeveral = items.length > 1;
  const cards = items.map((item) => ({ item, ...resultCard(item.question, context, isSeveral ? "join-result join-result--compact" : "join-result") }));
  const draw = (next: readonly RevealedItem[]): void => { next.forEach((item, index) => { cards[index]?.draw(item); }); };
  draw(items);
  // Several questions: the screen's title is the round's ("Golden pyramid"), or "Result" when the phone was not shown them.
  const kind = items[0]?.question === null ? say("result.label") : say("question.pyramid");
  const body = isSeveral
    ? [h("div", { class: "join-q-meta" }, h("h1", { class: "join-q-kind", tabindex: "-1" }, kind)), h("ol", { class: "join-pyramid" }, ...cards.map(({ item, card }) => questionRow(item.question, card)))]
    : [...headOf(items[0]?.question ?? null, say), ...cards.map(({ card }) => card)];
  const { picture } = page().model;
  return {
    top: picture === null ? { kind: "brand" } : { kind: "team", name: picture.name, hero: picture.hero },
    centre: false,
    body,
    actions: [],
    update: (next) => { if (next.kind === "revealed") draw(next.revealed.items); },
  };
}
