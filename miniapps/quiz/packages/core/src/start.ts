// A new quiz that opens on its next step (design research 2026-12-05, Top 10 #4): one standard round
// with one empty question, so "New quiz" leads straight to writing that question. And when a quiz
// can be played: once one of its questions is finished — until then the creator says what is missing.
import type { Quiz } from "./model.ts";
import { type Env, addRound, createQuiz, defaultEnv } from "./ops.ts";
import { addQuestion } from "./question-ops.ts";
import { type Registries, defaultRegistries } from "./registries.ts";
import { unfinishedQuestions } from "./complete.ts";

/** What {@link startQuiz} needs: the words come from the caller, the core has no texts and no clock. */
export interface StartInput {
  readonly name: string;
  /** The first round's name, e.g. "Round 1" in the app's language. */
  readonly roundName: string;
  readonly language: string;
  /** The current time (ISO 8601). */
  readonly now: string;
}

/** A started quiz and the places of its first round and question. */
export interface StartedQuiz {
  readonly quiz: Quiz;
  readonly roundId: string;
  readonly questionId: string;
}

/**
 * Creates a quiz with one standard round holding one empty question of the first registered kind and
 * answer type (a question's text and answer are typed in the editor; an empty one is "not finished").
 * @param input - the quiz's and the round's names, the player's language and the current time
 * @param env - gives the ids and the registries
 * @returns `undefined` only when the registries have no round kind, question kind or answer type
 */
export function startQuiz(input: StartInput, env: Env = defaultEnv): StartedQuiz | undefined {
  const empty = createQuiz({ name: input.name, language: input.language, now: input.now }, env);
  const withRound = addRound(empty, input.roundName, env);
  const roundId = withRound.rounds[0]?.id;
  if (roundId === undefined) return undefined;
  const quiz = addQuestion(withRound, roundId, {}, env);
  const questionId = quiz.rounds[0]?.questions[0]?.id;
  return questionId === undefined ? undefined : { quiz, roundId, questionId };
}

/**
 * Whether a quiz has something to play: at least one question that is finished (or of a kind this
 * version keeps without counting it). Play, Preview and Export wait for that.
 * @param quiz - the quiz
 * @param registries - the kinds and answer types this version knows
 */
export function canPlay(quiz: Quiz, registries: Registries = defaultRegistries): boolean {
  // Every round counts here, the tiebreak too: `unfinishedQuestions` counts in all of them.
  const questions = quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0);
  return questions > unfinishedQuestions(quiz, registries).length;
}
