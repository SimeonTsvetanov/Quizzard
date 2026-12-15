// The score screen of a round played alone and scored from its marks (SOLO-SPEC S5, S6), drawn by views/score.ts in
// place of the answers and the team table: one row per question — the answer given, the right one, its mark and the
// points it gave — then the round's points and the total. A typed answer gets two toggles ✓ / ✗; a press changes the
// game and the rows are synced in place, so the pressed button keeps the focus. A press of "next" refused
// (`soloNudge`) shows the bubble and focuses the first answer still to mark.
import { type Given, type Question, type Round, effectivePoints, finalMark, judge, scoreEntryOf, unmarked } from "@simeonts/quizzard-quiz-core/play";
import { roundScore, roundsTotal } from "../game/scores.ts";
import { type SoloQuiz, answerOf, isClosed, isScoredFromMarks, markOf, soloQuiz } from "../game/solo.ts";
import { type GameState, isSolo } from "../game/state.ts";
import { h } from "../render/h.ts";
import type { TextKey } from "../i18n/translate.ts";
import { icon } from "../render/icons.ts";
import { bubble } from "./bubble.ts";
import type { DrawnView, PlayEnv, ViewContext } from "./context.ts";
import { heading, kicker, roundButton, roundLine, viewRoot } from "./parts.ts";
import { answerLine, breakRow } from "./recap.ts";

/**
 * What the person gave, as the round's list of answers writes an answer: the picked options with their letters, True
 * or False in the quiz's language, the text typed, the digit, a list's texts — or "No answer".
 * @param env - the registries and the words
 * @param question - the question
 * @param given - what was given, if anything
 */
export function givenText(env: PlayEnv, question: Question, given: Given | undefined): string {
  switch (given?.type) {
    case undefined:
      return env.t("solo.noAnswer");
    case "open":
    case "number":
      return given.text;
    case "choice":
      return answerLine(env, { ...question, answer: { ...question.answer, correct: given.picked } });
    case "trueFalse":
      return answerLine(env, { ...question, answer: { type: given.type, correct: given.value } });
    case "digit":
      return answerLine(env, { ...question, answer: given });
    case "list":
      // The answers typed, in their places; SOLO-PLAN SP-02 draws one row per answer.
      return given.items.filter((item) => item.trim() !== "").join(" · ");
  }
}

/** A round scored from the answers given alone, with the quiz as the solo moves read it. */
export interface SoloRound {
  readonly round: Round;
  readonly quiz: SoloQuiz;
}

/**
 * The round of the context when it is scored from the answers given alone; `undefined` for a round scored by hand.
 * @param context - a score screen
 */
export function soloRound({ env, state, round }: ViewContext): SoloRound | undefined {
  if (!round) return undefined;
  const quiz = soloQuiz(env.file.quiz, env.lang);
  return isScoredFromMarks(state, round.id, quiz) ? { round, quiz } : undefined;
}

/** One question's row and how to bring it up to date. */
interface Row {
  readonly id: string;
  readonly element: HTMLElement;
  /** The ✓ of a typed answer the person marks; `null` for a fixed mark or a window without controls. */
  readonly right: HTMLButtonElement | null;
  readonly sync: (state: GameState) => void;
}

/** A mark as an icon with its words for screen readers; nothing while there is none. */
function sign(env: PlayEnv, mark: string | undefined): (Node | string)[] {
  if (mark === undefined) return [];
  const isRight = mark === "right";
  return [icon(isRight ? "check" : "x", 24), h("span", { class: "qp-visually-hidden" }, env.t(isRight ? "solo.right" : "solo.wrong"))];
}

/**
 * A question's row: its number, the two answers, the mark (two toggles for a typed one while the round is open; fixed
 * once its score screen was left, SOLO-SPEC §7) and its points.
 */
function row({ env, state, canEdit }: ViewContext, solo: SoloRound, question: Question, index: number): Row {
  const { round, quiz } = solo;
  const entry = scoreEntryOf(round);
  // A round counted through its entry (the Safe) gives a point a right answer; its bonus is in the round's sum.
  const worth = entry ? entry.toPoints(round, 1) - entry.toPoints(round, 0) : effectivePoints(round, question).value;
  const isOwn = canEdit && !isClosed(state, round.id) && !judge(question, answerOf(state, question.id), quiz.rules).fixed;
  const name = env.t("question.name", { n: index + 1 });
  const line = (label: string, text: string): HTMLElement => h("p", { class: "qp-solo-line" }, h("span", { class: "qp-solo-label" }, label), h("span", { class: "qp-solo-text" }, text));
  // ✓ and ✗: each a press of the move soloMark.
  const toggle = (isRight: boolean): HTMLButtonElement => {
    const mark = isRight ? "right" : "wrong";
    const button = roundButton(isRight ? "check" : "x", env.t(isRight ? "solo.markRight" : "solo.markWrong"), { "data-solo-mark": mark, "data-focus": `mark-${mark}:${question.id}` });
    button.addEventListener("click", () => { env.dispatch({ type: "soloMark", questionId: question.id, right: isRight }); });
    return button;
  };
  const right = isOwn ? toggle(true) : null;
  const wrong = isOwn ? toggle(false) : null;
  const wait = h("span", { class: "qp-solo-wait" }, env.t("solo.markIt"));
  const mark = right && wrong ? h("span", { class: "qp-solo-mark", role: "group", "aria-label": name }, right, wrong, wait) : h("span", { class: "qp-solo-mark" });
  const points = h("span", { class: "qp-solo-points" });
  const element = h("li", { class: "qp-solo-row", "data-solo-row": question.id },
    h("span", { class: "qp-solo-n", "aria-hidden": "true" }, String(index + 1)),
    h("div", { class: "qp-solo-texts" }, h("span", { class: "qp-visually-hidden" }, name), line(env.t("solo.yourAnswer"), givenText(env, question, answerOf(state, question.id))), line(env.t("solo.rightAnswer"), answerLine(env, question))),
    mark, points);
  const sync = (next: GameState): void => {
    const own = markOf(next, question.id);
    const final = finalMark(question, answerOf(next, question.id), own, quiz.rules);
    // E-08: the app's guess counts, but it is the person's to confirm — drawn apart from a mark they made, in words too.
    const isProposed = right !== null && own === undefined && final !== undefined;
    element.setAttribute("data-mark", final ?? "none");
    element.toggleAttribute("data-proposed", isProposed);
    points.textContent = final === "right" ? `+${env.number(worth)}` : "0";
    wait.hidden = final !== undefined && !isProposed;
    wait.textContent = env.t(isProposed ? "solo.suggested" : "solo.markIt");
    // The toggles stay where they are (a moved button would lose the focus); a fixed mark is drawn anew.
    if (right && wrong) {
      right.setAttribute("aria-pressed", String(final === "right"));
      wrong.setAttribute("aria-pressed", String(final === "wrong"));
    } else mark.replaceChildren(...sign(env, final), ...(final === undefined ? [wait] : []));
  };
  return { id: question.id, element, right, sync };
}

/**
 * The list of a round scored from the answers given alone, its sums and the bubble of S6, synced with every move.
 * @param context - the round's score screen
 * @param solo - the round and the quiz (see {@link soloRound})
 */
export function soloScore(context: ViewContext, solo: SoloRound): DrawnView {
  const { env, state, canEdit } = context;
  const { round, quiz } = solo;
  const rows = round.questions.map((question, index) => row(context, solo, question, index));
  const sum = h("span", { class: "qp-solo-sum", "data-solo-sum": "" });
  const all = h("span", { class: "qp-solo-total", "data-solo-total": "" });
  // Announced when it appears (a status region present from the start); empty while nothing waits.
  const gate = h("div", { class: "qp-solo-gate", role: "status" });
  let nudges = state.soloNudge ?? 0;
  const sync = (next: GameState): void => {
    const teamId = next.teams[0]?.id ?? "";
    for (const one of rows) one.sync(next);
    sum.textContent = env.t("solo.roundSum", { points: env.labels.points(roundScore(next, round.id, teamId)) });
    all.textContent = `${env.t("score.total")}: ${env.number(roundsTotal(next, teamId, round.id))}`;
    const waiting = unmarked(round, next.solo?.answers ?? {}, next.solo?.marks ?? {}, quiz.rules);
    const nudge = next.soloNudge ?? 0;
    // The bubble answers a press in the window with the controls; the room's window and the previews never show it (S12).
    if (waiting.length === 0 || nudge === 0 || !canEdit) gate.replaceChildren();
    else if (nudge !== nudges || gate.childElementCount === 0) gate.replaceChildren(bubble(env.t("solo.markFirst"), { "data-tail": "down" }));
    // Only a new refusal moves the focus: the first answer to mark, scrolled into its list.
    if (nudge > nudges && canEdit) rows.find((one) => one.id === waiting[0])?.right?.focus();
    nudges = nudge;
  };
  const list = h("ol", { class: "qp-solo-rows" }, ...rows.map((one) => one.element));
  const element = h("div", { class: "qp-solo-body" }, gate, list, h("p", { class: "qp-solo-sums" }, sum, all));
  sync(state);
  return { element, sync };
}

/**
 * A score screen's head: the round and the title, and the breaks for the host. Played alone there is no room to pause
 * (E-09: the breaks stay in the menu); a line says what to do instead (E-04, E-08), when there is something to do.
 * @param context - the round's score screen
 * @param title - its heading
 * @param hint - the line played alone; `null` = none
 */
export function scoreHeader({ env, state, round, canEdit }: ViewContext, title: HTMLElement, hint: TextKey | null): HTMLElement {
  const titles = h("div", { class: "qp-view-titles" }, kicker(...roundLine(env, round)), title);
  if (!isSolo(state)) return h("header", { class: "qp-view-head" }, titles, ...(canEdit ? [breakRow(env)] : []));
  if (hint !== null) titles.append(h("p", { class: "qp-sub", "data-solo-hint": "" }, env.t(hint)));
  return h("header", { class: "qp-view-head" }, titles);
}

/**
 * The score screen of a round played alone and scored from its marks (views/solo-score.ts): the list of its questions
 * with the answers given, in one part on every stage — the game passes over the upright reveal step there (player.ts).
 * @param context - the round's score screen
 * @param solo - the round and the quiz (see {@link soloRound})
 */
export function soloScoreStage(context: ViewContext, solo: SoloRound): DrawnView {
  const { env } = context;
  const list = soloScore(context, solo);
  // E-08: what the ✓ / ✗ are for, while a typed answer of the round can still be marked.
  const hint = list.element.querySelector("[data-solo-mark]") ? "solo.markHint" : null;
  const root = viewRoot("score", scoreHeader(context, heading(env.t("score.withAnswers")), hint), list.element);
  root.setAttribute("data-solo", "");
  return { ...list, element: root };
}
