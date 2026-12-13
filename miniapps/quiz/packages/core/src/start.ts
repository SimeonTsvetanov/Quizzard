// A new quiz made by hand ("New quiz" → its window, DECISIONS 2026-12-13): Create stores it with one empty standard
// round (`startQuiz`), so a quiz left at any moment — the window closed, the page reloaded, the app killed — always has
// where its questions go; the window's second step keeps that round or swaps it for a special one (`dropBlankRound`).
// Its language can still be changed in the window. And when a quiz can be played: once one of its questions is
// finished — until then the creator says what is missing.
import type { Quiz, Round } from "./model.ts";
import { type Env, addRound, createQuiz, defaultEnv, deleteRound } from "./ops.ts";
import { type Registries, defaultRegistries } from "./registries.ts";
import { unfinishedQuestions } from "./complete.ts";

/** What {@link startQuiz} needs: the words come from the caller, the core has no texts and no clock. */
export interface StartInput {
  readonly name: string;
  readonly language: string;
  /** The first round's name, e.g. "Round 1" in the app's language. */
  readonly roundName: string;
  /** The current time (ISO 8601). */
  readonly now: string;
}

/**
 * Creates the quiz "New quiz" stores at Create: one empty standard round (the first registered kind's defaults).
 * @param input - the quiz's and the round's names, the player's language and the current time
 * @param env - gives the ids and the registries
 */
export function startQuiz(input: StartInput, env: Env = defaultEnv): Quiz {
  return addRound(createQuiz({ name: input.name, language: input.language, now: input.now }, env), input.roundName, env);
}

/**
 * Removes a round while it is still exactly as it was made (`blank`: no question, nothing changed) — a new quiz's
 * "Round 1" when a special kind is chosen for its first round instead. The same quiz when the round is gone or changed.
 * @param quiz - the quiz
 * @param blank - the round as it was made
 */
export function dropBlankRound(quiz: Quiz, blank: Round): Quiz {
  const round = quiz.rounds.find((one) => one.id === blank.id);
  // Compared as data: the round may have been read back from storage since (another object, the same values).
  if (round === undefined || JSON.stringify(round) !== JSON.stringify(blank)) return quiz;
  return deleteRound(quiz, blank.id);
}

/**
 * Sets the language the quiz is played in; the same quiz when it already is.
 * @param quiz - the quiz
 * @param language - the player's language, e.g. "de"
 */
export function setQuizLanguage(quiz: Quiz, language: string): Quiz {
  return quiz.language === language ? quiz : { ...quiz, language };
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
