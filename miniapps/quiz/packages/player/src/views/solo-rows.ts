// The score screen's parts of a round played alone (SOLO-SPEC S5, §8 P5), used by views/solo-score.ts: the ✓ / ✗
// toggles and a fixed mark, and the rows of a Golden pyramid's question — its number and the accepted answers once,
// then one row per answer asked for: the answer given (or "No answer"), its mark and its point. A typed answer has the
// two toggles (the app's guess of a perfect match drawn apart, E-08); an empty one and one typed a second time have a
// fixed ✗, the second one saying why in words.
import { type Mark, type Question, type Round, answersAsked, finalItemMarks, judgeItems } from "@simeonts/quizzard-quiz-core/play";
import { type SoloQuiz, answerOf, isClosed, itemMarksOf } from "../game/solo.ts";
import type { GameState } from "../game/state.ts";
import { h } from "../render/h.ts";
import { icon } from "../render/icons.ts";
import type { PlayEnv, ViewContext } from "./context.ts";
import { roundButton } from "./parts.ts";
import { answerLine } from "./recap.ts";

/** One question's row of the list and how to bring it up to date. */
export interface ScoreRow {
  readonly id: string;
  readonly element: HTMLElement;
  /** The ✓ to focus when "next" is refused (S6): the first answer of the row still to mark; `null` when none waits. */
  readonly waiting: (state: GameState) => HTMLButtonElement | null;
  readonly sync: (state: GameState) => void;
}

/**
 * A mark as an icon with its words for screen readers; nothing while there is none.
 * @param env - the words
 * @param mark - the mark, if any
 */
export function markSign(env: PlayEnv, mark: Mark | undefined): (Node | string)[] {
  if (mark === undefined) return [];
  const isRight = mark === "right";
  return [icon(isRight ? "check" : "x", 24), h("span", { class: "qp-visually-hidden" }, env.t(isRight ? "solo.right" : "solo.wrong"))];
}

/**
 * The ✓ or ✗ of a typed answer: a press of the move `soloMark`.
 * @param env - the words and the moves
 * @param isRight - ✓ or ✗
 * @param focus - the key that keeps the focus on it through a redraw
 * @param item - which answer of a list; left out for a question answered alone
 */
export function markToggle(env: PlayEnv, isRight: boolean, focus: { readonly questionId: string; readonly key: string }, item?: number): HTMLButtonElement {
  const mark = isRight ? "right" : "wrong";
  const button = roundButton(isRight ? "check" : "x", env.t(isRight ? "solo.markRight" : "solo.markWrong"), { "data-solo-mark": mark, "data-focus": `mark-${mark}:${focus.key}` });
  button.addEventListener("click", () => { env.dispatch({ type: "soloMark", questionId: focus.questionId, right: isRight, ...(item === undefined ? {} : { item }) }); });
  return button;
}

/** One answer of a list: its row and how to bring it up to date. */
interface ItemRow {
  readonly element: HTMLElement;
  readonly right: HTMLButtonElement | null;
  readonly sync: (final: Mark | undefined, own: boolean | null | undefined) => void;
}

/** One answer of a list: the text given, the mark (toggles for a typed one while the round is open) and its point. */
function itemRow(context: ViewContext, question: Question, index: number, item: number, text: string, isTwice: boolean, canMark: boolean): ItemRow {
  const { env } = context;
  const name = env.t("solo.itemName", { q: index + 1, n: item + 1 });
  const right = canMark ? markToggle(env, true, { questionId: question.id, key: `${question.id}:${String(item)}` }, item) : null;
  const wrong = canMark ? markToggle(env, false, { questionId: question.id, key: `${question.id}:${String(item)}` }, item) : null;
  const wait = h("span", { class: "qp-solo-wait" });
  const mark = right && wrong ? h("span", { class: "qp-solo-mark", role: "group", "aria-label": name }, right, wrong, wait) : h("span", { class: "qp-solo-mark" });
  const points = h("span", { class: "qp-solo-points" });
  const words = h("span", { class: "qp-solo-answer" }, h("span", { class: "qp-visually-hidden" }, `${name}: `),
    h("span", { class: "qp-solo-text", ...(text === "" ? { "data-empty": "" } : {}) }, text === "" ? env.t("solo.noAnswer") : text),
    ...(isTwice ? [h("span", { class: "qp-solo-why" }, env.t("solo.twice"))] : []));
  const element = h("li", { class: "qp-solo-item", "data-solo-item": String(item) }, h("span", { class: "qp-solo-n", "aria-hidden": "true" }, String(item + 1)), words, mark, points);
  const sync = (final: Mark | undefined, own: boolean | null | undefined): void => {
    // E-08: the app's guess counts, but it is the person's to confirm — drawn apart from a mark they made, in words too.
    const isProposed = right !== null && typeof own !== "boolean" && final !== undefined;
    element.setAttribute("data-mark", final ?? "none");
    element.toggleAttribute("data-proposed", isProposed);
    points.textContent = final === "right" ? `+${env.number(1)}` : "0";
    wait.hidden = final !== undefined && !isProposed;
    wait.textContent = env.t(isProposed ? "solo.suggested" : "solo.markIt");
    if (right && wrong) {
      right.setAttribute("aria-pressed", String(final === "right"));
      wrong.setAttribute("aria-pressed", String(final === "wrong"));
    } else mark.replaceChildren(...markSign(env, final));
  };
  return { element, right, sync };
}

/**
 * The rows of a Golden pyramid's question played alone (§8 P5): its number, the accepted answers once ("Right answers:
 * Rome, Paris …", the round's list line), then one row per answer asked for.
 * @param context - the round's score screen
 * @param solo - the round and the quiz as the solo moves read it
 * @param question - the question, whose answer is a list
 * @param index - its place in the round, from 0
 */
export function listRow(context: ViewContext, solo: { readonly round: Round; readonly quiz: SoloQuiz }, question: Question, index: number): ScoreRow {
  const { env, state, canEdit } = context;
  const asks = answersAsked(solo.round, index, solo.quiz.rules.rounds);
  const given = answerOf(state, question.id);
  const texts = given?.type === "list" ? given.items : [];
  // The answers are final here (their screen was left): which of them take a mark is known once.
  const judged = judgeItems(question, given, asks);
  const isOpen = canEdit && !isClosed(state, solo.round.id);
  const items = judged.map((judgement, item) => {
    const text = (texts[item] ?? "").trim();
    return itemRow(context, question, index, item, text, judgement.fixed && text !== "", isOpen && !judgement.fixed);
  });
  const head = h("p", { class: "qp-solo-line" }, h("span", { class: "qp-solo-label" }, env.t("solo.rightAnswers")), h("span", { class: "qp-solo-text" }, answerLine(env, question)));
  const element = h("li", { class: "qp-solo-row", "data-solo-row": question.id, "data-solo-list": "" },
    h("span", { class: "qp-solo-n", "aria-hidden": "true" }, String(index + 1)),
    h("div", { class: "qp-solo-texts" }, h("span", { class: "qp-visually-hidden" }, env.t("question.name", { n: index + 1 })), head),
    h("ol", { class: "qp-solo-items" }, ...items.map((one) => one.element)));
  const marksOf = (next: GameState): readonly (Mark | undefined)[] => finalItemMarks(question, answerOf(next, question.id), itemMarksOf(next, question.id), asks);
  return {
    id: question.id,
    element,
    waiting: (next) => items[marksOf(next).indexOf(undefined)]?.right ?? null,
    sync: (next) => {
      const finals = marksOf(next);
      const own = itemMarksOf(next, question.id);
      items.forEach((one, item) => { one.sync(finals[item], own?.[item]); });
    },
  };
}
