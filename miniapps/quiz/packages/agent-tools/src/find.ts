// Finding what a call names — a quiz, a round, a question — and putting a changed quiz back: each step either gives
// the thing or the refusal that says which id was not found and which tool lists the right ones (SPEC R4).
import { type Env, QUIZ_MEDIA_MAX_BYTES, type Question, type Quiz, type Round, findQuestion, touch } from "@simeonts/quizzard-quiz-core";
import type { PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import { issueLines } from "./issues.ts";
import { RESULT_MAX, fail, fittingLines, shown } from "./result.ts";
import type { Failure, StoredQuiz, ToolEnv, Workspace, WriteOutcome } from "./types.ts";

/** A round and its place among all the quiz's rounds (from 0). */
export interface RoundPlace {
  readonly round: Round;
  readonly index: number;
}

/** A question, its round and both places (from 0). */
export interface QuestionSpot {
  readonly round: Round;
  readonly roundIndex: number;
  readonly question: Question;
  readonly index: number;
}

/**
 * What the core's edits need: the workspace's ids and the registries.
 * @param workspace - gives the ids
 * @param env - gives the registries
 */
export function coreEnv(workspace: Pick<Workspace, "ids">, env: ToolEnv): Env {
  return { ids: workspace.ids, registries: env.registries };
}

/**
 * The quiz of an id, or the refusal.
 * @param workspace - the app's side
 * @param quizId - the id the assistant sent
 */
export async function quizOf(workspace: Workspace, quizId: string): Promise<StoredQuiz | Failure> {
  const stored = await workspace.read(quizId);
  return stored ?? fail(`There is no quiz with id ${shown(quizId)}. Call list_quizzes for the ids of the person's quizzes.`);
}

/**
 * The round of an id, or the refusal.
 * @param quiz - the quiz
 * @param roundId - the id the assistant sent
 */
export function roundOf(quiz: Quiz, roundId: string): RoundPlace | Failure {
  const index = quiz.rounds.findIndex((round) => round.id === roundId);
  const round = quiz.rounds[index];
  return round ? { round, index } : fail(`The quiz has no round with id ${shown(roundId)}. Call get_quiz for the ids of its rounds.`);
}

/**
 * The question of an id, or the refusal.
 * @param quiz - the quiz
 * @param questionId - the id the assistant sent
 */
export function questionOf(quiz: Quiz, questionId: string): QuestionSpot | Failure {
  const place = findQuestion(quiz, questionId);
  if (!place) return fail(`The quiz has no question with id ${shown(questionId)}. Call get_round for the ids of a round's questions.`);
  return { ...place, roundIndex: quiz.rounds.indexOf(place.round) };
}

/**
 * Why a change was not kept, as a sentence; `undefined` when it was.
 * @param outcome - what the workspace said
 */
export function outcomeFailure(outcome: WriteOutcome): Failure | undefined {
  if (outcome.ok) return undefined;
  switch (outcome.reason) {
    case "gone":
      return fail("Nothing was changed: the quiz is no longer in the app (it was deleted meanwhile). Call list_quizzes.");
    case "busy":
      return fail("Nothing was changed: the app cannot take a change right now (a game is being played, or another change is still running). Try again in a moment, or ask the person.");
    case "offline":
      return fail("Nothing was changed: the pictures could not be fetched because the device is offline. Try again later, or send it without pictures.");
    case "slow":
      return fail("Nothing was changed: fetching the pictures took too long. Try again with fewer pictures in one call, or send it without pictures.");
    case "space":
      return fail(`Nothing was changed: there is no room for the pictures (the device is full, or the quiz has reached its ${String(QUIZ_MEDIA_MAX_BYTES / (1024 * 1024))} MB of media). Send it with fewer pictures.`);
    case "pictures":
      return fail(`Nothing was changed: these pictures could not be had. Fix them or leave them out, then call again:\n${fittingLines(issueLines(outcome.issues), RESULT_MAX / 2)}`);
    default:
      return outcome satisfies never;
  }
}

/**
 * Puts a changed quiz in place, stamped with the time of the change.
 * @param workspace - the app's side
 * @param quiz - the quiz after the change
 * @param pictures - pictures it newly points at
 * @returns the refusal when the workspace did not take it
 */
export async function save(workspace: Workspace, quiz: Quiz, pictures: readonly PendingPicture[] = []): Promise<Failure | undefined> {
  return outcomeFailure(await workspace.replace(touch(quiz, workspace.now()), pictures));
}
