// A new quiz made by hand ("New quiz" → its window → Create, DECISIONS 2026-12-13): one empty standard round, so the
// quiz's page shows where the questions go and the person opens it to write the first one. And when a quiz can be
// played: once one of its questions is finished — until then the creator says what is missing.
import type { Quiz } from "./model.ts";
import { type Env, addRound, createQuiz, defaultEnv } from "./ops.ts";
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

/** A started quiz and the place of its first round. */
export interface StartedQuiz {
  readonly quiz: Quiz;
  readonly roundId: string;
}

/**
 * Creates a quiz with one empty round of the first registered round kind (the standard round); its questions are
 * added on the round's screen.
 * @param input - the quiz's and the round's names, the player's language and the current time
 * @param env - gives the ids and the registries
 * @returns `undefined` only when the registries have no round kind
 */
export function startQuiz(input: StartInput, env: Env = defaultEnv): StartedQuiz | undefined {
  const empty = createQuiz({ name: input.name, language: input.language, now: input.now }, env);
  const quiz = addRound(empty, input.roundName, env);
  const roundId = quiz.rounds[0]?.id;
  return roundId === undefined ? undefined : { quiz, roundId };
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
