// The quiz languages by name, for the AI prompts and the AI form (loaded with the draft door, never with the first open):
// each language's name in English, its own name, the English "or" list the prompts name the languages with and the codes.
import { QUIZ_LANGUAGES, type QuizLang } from "../languages.ts";

/** Each language's name in English: what the prompts tell an assistant. */
export const QUIZ_LANGUAGE_NAMES: Readonly<Record<QuizLang, string>> = { en: "English", bg: "Bulgarian", de: "German" };

/** Each language's own name, never translated: a person finds their language in a list by it. */
export const QUIZ_LANGUAGE_OWN_NAMES: Readonly<Record<QuizLang, string>> = { en: "English", bg: "Български", de: "Deutsch" };

/**
 * Joins items as an English list with "or": "a", "a or b", "a, b or c" (the prompts name every language with it).
 * @param items - the items, in order
 */
export function orList(items: readonly string[]): string {
  const last = items.at(-1);
  return items.length < 2 || last === undefined ? items.join("") : `${items.slice(0, -1).join(", ")} or ${last}`;
}

/** The codes a draft's `language` may be, as the guide writes them: `"en"`, `"bg"` or `"de"`. */
export const QUIZ_LANGUAGE_CODES = orList(QUIZ_LANGUAGES.map((lang) => `\`"${lang}"\``));
