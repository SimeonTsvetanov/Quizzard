// One question's points for a team's phone (online ARCHITECTURE §3): the round's points as a game alone counts them
// (`soloRoundPoints`), with the team's sheet cut to that one question. They add up to the round's in a standard round
// and a Golden pyramid (test/question-points.test.ts); a round kind with its own score entry turns the count of right
// answers into points as a whole (the Safe's bonus), so there a question has none of its own. Pure.
import { type GameState, type SoloQuiz, scoreEntryOf, soloRoundPoints } from "@simeonts/quizzard-quiz-player/kit";
import { onlineOf, sheetOf } from "./model.ts";

/** A record cut to one key. */
function only<T>(record: Readonly<Record<string, T>> | undefined, key: string): Readonly<Record<string, T>> {
  // Because `Object.hasOwn` has just said the key is the record's own.
  return record !== undefined && Object.hasOwn(record, key) ? { [key]: record[key] as T } : {};
}

/**
 * Returns the points one question gives a team in an online game, as its round would count them for that question alone.
 * @param state - the online game
 * @param quiz - the quiz
 * @param teamId - the team
 * @param questionId - the question
 * @returns `null` where a question has no points of its own: a round kind with its own score entry (the Safe: "shown
 * with the round"), a round with points by hand (Laugh, Task, or typed for this team), an unknown question or team,
 * a game not online
 */
export function questionPoints(state: GameState, quiz: SoloQuiz, teamId: string, questionId: string): number | null {
  const online = onlineOf(state);
  const placed = quiz.questions.get(questionId);
  if (online === undefined || placed === undefined || !state.teams.some((team) => team.id === teamId)) return null;
  const { round } = placed;
  const sheet = sheetOf(online, teamId);
  if (scoreEntryOf(round, quiz.rules.rounds) !== null || sheet.byHand?.includes(round.id) === true) return null;
  return soloRoundPoints(round, only(sheet.answers, questionId), only(sheet.marks, questionId), quiz.rules, only(sheet.itemMarks, questionId)) ?? null;
}
