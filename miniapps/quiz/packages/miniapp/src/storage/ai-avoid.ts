// The answers of the last questions taken from an AI assistant, per language (core draft/avoid.ts): the next prompt asks
// not to use them again, so the same topic does not bring the same best-known facts every time. Kept in the creator's
// own preferences (contract `storage.prefs`, key `ai.avoid`); the AI window forgets them alone (screens/ai/forget.ts),
// "Clear" next to Quizzes in Settings → Your data with every quiz; read back through a check, so a broken or
// hand-made value never reaches a prompt.
import { AVOID_ANSWER_MAX, QUIZ_LANGUAGES, type QuizLang } from "@simeonts/quizzard-quiz-core/draft";

/** The mini-app's own small preferences (contract `storage.prefs`). */
interface Prefs {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): boolean;
  remove(key: string): void;
}

/** The languages questions are written in: every language a quiz can be in. */
export type AvoidLanguage = QuizLang;

/** The preference key the answers are kept under. */
export const AVOID_KEY = "ai.avoid";
/** Most answers kept per language: about the last ten rounds — more than any prompt's line holds. */
export const AVOID_KEPT = 60;

/** The kept answers of one language, checked: texts only, none longer than core keeps, at most {@link AVOID_KEPT}. */
function listOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((one): one is string => typeof one === "string" && one !== "" && one.length <= AVOID_ANSWER_MAX).slice(0, AVOID_KEPT);
}

/**
 * The answers to avoid in a language, newest first; none when nothing (or something broken) is kept.
 * @param prefs - the mini-app's preferences
 * @param language - the language of the questions
 */
export function readAvoid(prefs: Prefs, language: AvoidLanguage): readonly string[] {
  const kept = prefs.get<unknown>(AVOID_KEY, null);
  if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return [];
  return listOf((kept as Readonly<Record<string, unknown>>)[language]);
}

/** Writes one language's list: each answer once (case aside), the first {@link AVOID_KEPT}; the other language's stays. */
function keep(prefs: Prefs, language: AvoidLanguage, answers: readonly string[]): void {
  const seen = new Set<string>();
  const unique = answers.filter((answer) => {
    const key = answer.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const others = QUIZ_LANGUAGES.filter((one) => one !== language).map((one) => [one, readAvoid(prefs, one)]);
  prefs.set(AVOID_KEY, { [language]: unique.slice(0, AVOID_KEPT), ...Object.fromEntries(others) });
}

/**
 * Keeps the answers of questions just taken from an assistant: newest first, each once (case aside), the oldest
 * dropped past {@link AVOID_KEPT}; the other language's list stays as it was.
 * @param prefs - the mini-app's preferences
 * @param language - the language of the questions
 * @param answers - their short answers, in order (core `answersToAvoid`)
 */
export function rememberAnswers(prefs: Prefs, language: AvoidLanguage, answers: readonly string[]): void {
  if (answers.length === 0) return;
  keep(prefs, language, [...answers, ...readAvoid(prefs, language)]);
}

/**
 * Counts the answers kept, every language together: what "Forget answers from earlier AI quizzes" would forget.
 * @param prefs - the mini-app's preferences
 */
export function countAvoid(prefs: Prefs): number {
  return QUIZ_LANGUAGES.reduce((sum, language) => sum + readAvoid(prefs, language).length, 0);
}

/**
 * Forgets every kept answer, in every language, and leaves the quizzes alone.
 * @param prefs - the mini-app's preferences
 * @returns Undo: puts the forgotten answers back behind any remembered since, so the newest stay first
 */
export function forgetAnswers(prefs: Prefs): () => void {
  const forgotten = QUIZ_LANGUAGES.map((language) => [language, readAvoid(prefs, language)] as const);
  prefs.remove(AVOID_KEY);
  return () => {
    for (const [language, answers] of forgotten) if (answers.length > 0) keep(prefs, language, [...readAvoid(prefs, language), ...answers]);
  };
}
