// Round kind `tiebreak`, the tiebreak questions (TIEBREAK-PLAN §1.2): played only when two or more teams
// finish level on first place after the last round, one question at a time, the closest answer winning.
// It is a round (media, ids, export, print and the AI check reuse everything rounds have) that stands
// apart: never counted, numbered or played in the round flow — `screens()` is empty, so this and older
// versions pass it by — and one per quiz, last (`normalizeTiebreak`). Its questions are free, like a
// standard round's. Free of Zod: the player reaches it through `play.ts`.
import { type NumberAnswer, numberValue } from "../answers/shapes.ts";
import type { Question, Round } from "../model.ts";
import type { PlayerScreen, RoundKind } from "./round-kind.ts";

/** The answer type a new tiebreak question gets: the closest number wins. */
const NUMBER_TYPE: NumberAnswer["type"] = "number";

/** The tiebreak's round kind id. */
export const TIEBREAK_KIND = "tiebreak";
/** Questions of a tiebreak added by hand. */
export const TIEBREAK_START = 3;
/** Questions the AI always writes. */
export const TIEBREAK_AI = 5;
/** The time of a new tiebreak's questions, in seconds. */
export const TIEBREAK_SECONDS = 30;

/** The screens of the shootout, played after the last round only when first place is shared (§5). */
export const SHOOTOUT_SCREENS = {
  /** "Tiebreak!": the teams level on first place and the rules. */
  intro: "shootout",
  /** One tiebreak question with its timer. */
  question: "shootout-question",
  /** Its answer, each team's number or mark, and who won it. */
  answer: "shootout-answer",
} as const;

/**
 * Round kind `tiebreak`: questions free (no shape), at least one, new ones a Number; no screens in the
 * round flow — the player places them with {@link shootoutPlaces}.
 */
export const tiebreakRound: RoundKind = { id: TIEBREAK_KIND, apart: true, minQuestions: 1, newAnswerType: NUMBER_TYPE, screens: () => [] };

/** Whether a question can be played in the shootout: it asks something and, as a Number, has its number. */
function isPlayable(question: Question): boolean {
  if (question.prompt.trim() === "") return false;
  return question.answer.type !== NUMBER_TYPE || numberValue(question.answer) !== null;
}

/**
 * The tiebreak questions the shootout plays: those with a question text and, for a Number answer, the
 * number. An unfinished one is left out of the game (the creator still lists it as unfinished).
 * @param round - the tiebreak round
 */
export function shootoutQuestions(round: Round): readonly Question[] {
  return round.questions.filter(isPlayable);
}

/**
 * The shootout's screens in play order: the intro, then each played question and its answer. None when
 * no question can be played — the game then ends as it would without a tiebreak.
 * @param round - the tiebreak round
 */
export function shootoutPlaces(round: Round): readonly PlayerScreen[] {
  const questions = shootoutQuestions(round);
  if (questions.length === 0) return [];
  const roundId = round.id;
  return [
    { screen: SHOOTOUT_SCREENS.intro, roundId },
    ...questions.flatMap((question) => [
      { screen: SHOOTOUT_SCREENS.question, roundId, questionId: question.id },
      { screen: SHOOTOUT_SCREENS.answer, roundId, questionId: question.id },
    ]),
  ];
}
