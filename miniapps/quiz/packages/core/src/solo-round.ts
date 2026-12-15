// Playing alone, a round as a whole (SOLO-SPEC S5, S6, §8 P4): how many answers each question takes on the slide,
// whether the round is answered there at all, the marks that count for each answer, the answers still to mark and the
// round's points. Pure and free of Zod, like solo.ts, which judges one question.
import { effectivePoints } from "./effective.ts";
import type { Question, Round } from "./model.ts";
import { isListAnswer } from "./answers/special-shapes.ts";
import type { Registry } from "./registry.ts";
import type { RoundKind } from "./rounds/round-kind.ts";
import { listAnswersAt, scoreEntryOf } from "./round-points.ts";
import { type GivenAnswers, type Mark, type OwnItemMarks, type OwnMarks, type SoloRules, finalItemMarks, finalMark, isAnswerable, ownValue } from "./solo.ts";

/** What the person gave and marked in a round: the answers, the marks of answers given alone, the marks of a list's answers. */
export interface SoloPlay {
  readonly answers: GivenAnswers;
  readonly marks: OwnMarks;
  /** Left out = none. */
  readonly itemMarks?: OwnItemMarks;
}

/**
 * How many answers the question at a place of the round takes on the slide: one for a type answered alone
 * ({@link isAnswerable}), the round kind's number for a list (`RoundKind.answersAt`: a Golden pyramid's n).
 * @param round - the round
 * @param index - the question's place, from 0
 * @param rounds - the round kinds; left out = the built-in ones
 * @returns 0 for a question not answered on the slide (a list in a kind without `answersAt`, a "none", an unknown type, no question)
 */
export function answersAsked(round: Round, index: number, rounds?: Pick<Registry<RoundKind>, "get">): number {
  const question = round.questions[index];
  if (question === undefined) return 0;
  if (isAnswerable(question)) return 1;
  return (isListAnswer(question.answer) ? listAnswersAt(round, index, rounds) : undefined) ?? 0;
}

/**
 * Whether every question of the round is answered on the slide (S2, §8 P1): a round with one that is not has its
 * points entered by hand (S9: Laugh, Task, a list outside a Golden pyramid).
 * @param round - the round
 * @param rounds - the round kinds; left out = the built-in ones
 */
export function isAnsweredOnSlide(round: Round, rounds?: Pick<Registry<RoundKind>, "get">): boolean {
  return round.questions.every((_question, index) => answersAsked(round, index, rounds) > 0);
}

/**
 * The marks that count for the question at a place of the round: one for a question answered alone ({@link finalMark}),
 * one per answer asked for of a list ({@link finalItemMarks}).
 * @param round - the round
 * @param index - the question's place, from 0
 * @param played - what the person gave and marked
 * @param rules - the quiz's language and the round kinds
 * @returns `undefined` where a typed answer still needs the person's mark; none for a question not answered on the slide
 */
export function questionMarks(round: Round, index: number, played: SoloPlay, rules: SoloRules): readonly (Mark | undefined)[] {
  const question = round.questions[index];
  const asks = answersAsked(round, index, rules.rounds);
  if (question === undefined || asks === 0) return [];
  const given = ownValue(played.answers, question.id);
  if (isAnswerable(question)) return [finalMark(question, given, ownValue(played.marks, question.id), rules)];
  return finalItemMarks(question, given, ownValue(played.itemMarks, question.id), asks);
}

/**
 * The round's questions with an answer that still needs a mark (S6, §8 P5), in the round's order.
 * @param round - the round
 * @param answers - what the person gave, by question id
 * @param marks - the person's own marks of answers given alone, by question id
 * @param rules - the quiz's language and the round kinds
 * @param itemMarks - the person's own marks of a list's answers, by question id; left out = none
 * @returns none for a round not answered on the slide ({@link isAnsweredOnSlide}): its points are entered by hand, as
 * {@link soloRoundPoints} says, so nothing in it waits for a mark
 */
export function unmarked(round: Round, answers: GivenAnswers, marks: OwnMarks, rules: SoloRules, itemMarks: OwnItemMarks = {}): readonly string[] {
  if (!isAnsweredOnSlide(round, rules.rounds)) return [];
  const played: SoloPlay = { answers, marks, itemMarks };
  return round.questions.filter((_question, index) => questionMarks(round, index, played, rules).includes(undefined)).map((question) => question.id);
}

/**
 * The round's points of a solo game (S5): the points of the questions answered alone and marked right (the question's
 * own, else the round's), and 1 for each answer of a list marked right (§8 P4). A round kind with its own score entry
 * gets the count of right answers through it (the Safe: digits right, plus its bonus when all are). An answer not
 * marked yet gives nothing.
 * @param round - the round
 * @param answers - what the person gave, by question id
 * @param marks - the person's own marks of answers given alone, by question id
 * @param rules - the quiz's language and the round kinds
 * @param itemMarks - the person's own marks of a list's answers, by question id; left out = none
 * @returns `undefined` when a question of the round is not answered on the slide (S9: its points are entered by hand)
 */
export function soloRoundPoints(round: Round, answers: GivenAnswers, marks: OwnMarks, rules: SoloRules, itemMarks: OwnItemMarks = {}): number | undefined {
  if (!isAnsweredOnSlide(round, rules.rounds)) return undefined;
  const played: SoloPlay = { answers, marks, itemMarks };
  const rightAlone: Question[] = [];
  let rightItems = 0;
  round.questions.forEach((question, index) => {
    const right = questionMarks(round, index, played, rules).filter((mark) => mark === "right").length;
    if (!isAnswerable(question)) rightItems += right;
    else if (right > 0) rightAlone.push(question);
  });
  const entry = scoreEntryOf(round, rules.rounds);
  if (entry) return entry.toPoints(round, rightAlone.length + rightItems);
  return rightAlone.reduce((sum, question) => sum + effectivePoints(round, question).value, rightItems);
}
