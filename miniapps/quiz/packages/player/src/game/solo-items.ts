// Playing alone, the answers of a Golden pyramid's list one by one (SOLO-SPEC §8 P4): the person's mark of one answer,
// and the marks made final when its round is left — the person's own, else the app's proposal. Pure; used by the
// reducer's solo moves (solo-step.ts).
import { type Question, type Round, answersAsked, isAnswerable, judgeItems } from "@simeonts/quizzard-quiz-core/play";
import { type PlacedQuestion, type SoloQuiz, answerOf, answersOf, itemMarksOf, withSolo } from "./solo.ts";
import type { GameState, Solo } from "./state.ts";

const NOTHING: Solo = { answers: {}, marks: {} };

/**
 * The marks of a list's answers made final (§8 P4): the person's own, else the app's proposal made a mark; a fixed one
 * stays without (`null`). `undefined` when nothing changes: not a list, or every answer already settled.
 * @param state - the game
 * @param round - the question's round
 * @param question - the question
 * @param index - its place in the round, from 0
 * @param quiz - the quiz
 */
export function frozenItems(state: GameState, round: Round, question: Question, index: number, quiz: SoloQuiz): readonly (boolean | null)[] | undefined {
  const asks = answersAsked(round, index, quiz.rules.rounds);
  if (isAnswerable(question) || asks === 0) return undefined;
  const own = itemMarksOf(state, question.id);
  const judgements = judgeItems(question, answerOf(state, question.id), asks);
  if (judgements.every((judgement, item) => judgement.fixed || typeof own?.[item] === "boolean")) return undefined;
  return judgements.map((judgement, item) => {
    const mark = own?.[item];
    if (typeof mark === "boolean") return mark;
    return judgement.fixed ? null : judgement.proposed === "right";
  });
}

/**
 * The person's mark of answer `item` of a list (§8 P4), the others kept; the same state for an item that is not one
 * of the answers asked for, a fixed one (empty, typed twice) and the same mark.
 * @param state - the game; never changed
 * @param placed - the question and its round
 * @param item - the answer's place in the list, from 0, as the move carries it (checked here)
 * @param right - the mark
 * @param quiz - the quiz
 */
export function markItem(state: GameState, placed: PlacedQuestion, item: unknown, right: boolean, quiz: SoloQuiz): GameState {
  const { question } = placed;
  const asks = answersOf(placed, quiz);
  if (typeof item !== "number" || !Number.isInteger(item) || item < 0 || item >= asks) return state;
  const own = itemMarksOf(state, question.id);
  if (judgeItems(question, answerOf(state, question.id), asks)[item]?.fixed !== false || own?.[item] === right) return state;
  const solo = state.solo ?? NOTHING;
  const marks = Array.from({ length: asks }, (_, index) => (index === item ? right : (own?.[index] ?? null)));
  return withSolo(state, { ...solo, itemMarks: { ...solo.itemMarks, [question.id]: marks } });
}
