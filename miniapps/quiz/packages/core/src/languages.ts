// The languages a quiz is written and played in (docs/languages/PLAN.md G-01): one list, English first — the language
// a quiz falls back to. One more code here makes the compiler name every `Record<QuizLang, …>` that needs its words
// (prompts, issue messages, number reading); scripts/languages.test.ts keeps the list equal to the app's. Only the
// list and its guards: the creator's first open and the player carry this file; the names live in draft/language-names.ts.

/** Every language a quiz can be in, English first. */
export const QUIZ_LANGUAGES = ["en", "bg", "de"] as const;

/** A language a quiz can be in. */
export type QuizLang = (typeof QUIZ_LANGUAGES)[number];

/**
 * Tells whether a value is one of {@link QUIZ_LANGUAGES}.
 * @param value - any value (a stored choice, a form's value)
 */
export function isQuizLang(value: unknown): value is QuizLang {
  return (QUIZ_LANGUAGES as readonly unknown[]).includes(value);
}

/**
 * Returns a quiz's language as one of {@link QUIZ_LANGUAGES}: the code itself when it is listed, else English.
 * @param language - `Quiz.language` (any string a file or a draft brought)
 */
export function quizLang(language: string): QuizLang {
  return isQuizLang(language) ? language : "en";
}
