// Which rounds are played in the round flow and which stand apart (the tiebreak, TIEBREAK-PLAN §1.2-1.3):
// every place that counts or numbers rounds asks here, never a kind name. Its own file, not tiebreak.ts,
// because the default registry is built from kinds.ts, which lists the tiebreak's entry. Free of Zod.
import type { Quiz, Round } from "../model.ts";
import type { Registry } from "../registry.ts";
import { createRoundKinds } from "./kinds.ts";
import type { RoundKind } from "./round-kind.ts";

/** The round kinds these functions ask when no other registry is given. */
const builtIn = createRoundKinds();

/** What the functions need of a round registry. */
export type RoundKinds = Pick<Registry<RoundKind>, "get">;

/**
 * Whether a round stands apart from the round flow (a tiebreak); an unknown kind does not.
 * @param round - any round
 * @param kinds - the round kinds
 */
export function isApart(round: Round, kinds: RoundKinds = builtIn): boolean {
  return kinds.get(round.kind)?.apart === true;
}

/**
 * The rounds played one after another, in order: all but the ones apart.
 * @param quiz - the quiz
 * @param kinds - the round kinds
 */
export function playedRounds(quiz: Quiz, kinds: RoundKinds = builtIn): readonly Round[] {
  return quiz.rounds.filter((round) => !isApart(round, kinds));
}

/**
 * The quiz's tiebreak: its first round apart (after normalization the only one, last), if any.
 * @param quiz - the quiz
 * @param kinds - the round kinds
 */
export function tiebreakOf(quiz: Quiz, kinds: RoundKinds = builtIn): Round | undefined {
  return quiz.rounds.find((round) => isApart(round, kinds));
}
