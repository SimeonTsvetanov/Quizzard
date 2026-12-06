// What every press of an AI job that writes questions draws (core draft/variety.ts) — angles, how many web searches,
// the answers of earlier AI quizzes to avoid (storage/ai-avoid.ts) — and the answers it remembers once the job took
// an assistant's answer into the quiz (ai/jobs.ts, rounds-job.ts, tiebreak-job.ts).
import type { Question } from "@simeonts/quizzard-quiz-core";
import { type Variety, answersToAvoid, cryptoRandom, drawVariety } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import { type AvoidLanguage, readAvoid, rememberAnswers } from "../../storage/ai-avoid.ts";

/** New questions per angle in "Write questions with AI": a few questions keep to one way in, more get a second. */
const QUESTIONS_PER_ANGLE = 6;
/** Most angles new questions of one round get: the round keeps its own subject. */
const QUESTION_ANGLES_MAX = 2;

/** The language a quiz's questions are written in, as the lists of answers are kept. */
function avoidLanguage(language: string): AvoidLanguage {
  return language === "bg" ? "bg" : "en";
}

/**
 * What one press draws: an angle per round (or per tiebreak question), the searches and the answers to avoid.
 * @param app - the mounted creator
 * @param language - the language of the questions
 * @param count - how many angles: standard rounds, or tiebreak questions
 * @param options - `isNumeric`: only angles whose answers are numbers (the tiebreak)
 */
export function drawFor(app: App, language: string, count: number, options: { readonly isNumeric?: boolean } = {}): Variety {
  const avoid = readAvoid(app.context.storage.prefs, avoidLanguage(language));
  // A fresh draw from the browser's crypto on every press: the same topic twice gets different angles.
  return drawVariety({ count, avoid, random: cryptoRandom, ...(options.isNumeric === true ? { isNumeric: true } : {}) });
}

/**
 * How many angles new questions of one round get.
 * @param questions - how many new questions are asked for
 */
export function questionAngles(questions: number): number {
  return Math.min(QUESTION_ANGLES_MAX, Math.max(1, Math.ceil(questions / QUESTIONS_PER_ANGLE)));
}

/**
 * Remembers the answers of questions just taken from an assistant, so the next prompt in their language avoids them.
 * @param app - the mounted creator
 * @param language - the language of the questions
 * @param questions - the questions the answer brought
 */
export function rememberTaken(app: App, language: string, questions: readonly Question[]): void {
  rememberAnswers(app.context.storage.prefs, avoidLanguage(language), answersToAvoid(questions));
}
