// The size of a quiz and its rounds: questions and the play time of their timers. The played rounds
// count; the tiebreak, which may never be played, does not (TIEBREAK-PLAN §1.3).
import { effectiveSeconds } from "./effective.ts";
import type { Quiz, Round } from "./model.ts";
import { type Registries, defaultRegistries } from "./registries.ts";
import { playedRounds } from "./rounds/apart.ts";

/** The size of a round or a quiz: questions and the play time of their timers, in seconds. */
export interface Totals {
  readonly rounds: number;
  readonly questions: number;
  readonly seconds: number;
}

/**
 * Questions and timer time of one round.
 * @param round - the round
 */
export function roundTotals(round: Round): Totals {
  const seconds = round.questions.reduce((sum, question) => sum + effectiveSeconds(round, question), 0);
  return { rounds: 1, questions: round.questions.length, seconds };
}

/**
 * Rounds, questions and timer time of the played quiz (reveals, score entry and the tiebreak, which may
 * never be played, are not counted).
 * @param quiz - the quiz
 * @param registries - which round kinds stand apart
 */
export function totals(quiz: Quiz, registries: Registries = defaultRegistries): Totals {
  return playedRounds(quiz, registries.rounds).map(roundTotals).reduce((sum, part) => ({ rounds: sum.rounds + 1, questions: sum.questions + part.questions, seconds: sum.seconds + part.seconds }), { rounds: 0, questions: 0, seconds: 0 });
}
