// A new quiz made by hand ("New quiz" → its window, DECISIONS 2026-12-13): Create makes an empty quiz (core
// `createQuiz`), its language can still be changed in the window, and its first round comes from the window's second
// step. And when a quiz can be played: once one of its questions is finished — until then the creator says what is missing.
import type { Quiz } from "./model.ts";
import { type Registries, defaultRegistries } from "./registries.ts";
import { unfinishedQuestions } from "./complete.ts";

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
