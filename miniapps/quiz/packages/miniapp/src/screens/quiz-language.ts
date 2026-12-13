// The quiz's language as a list to pick from — one list, the same labels and order wherever a new quiz is given its
// language: the whole-quiz AI form (screens/ai/form.ts) and the "New quiz" window (screens/new-quiz-window.ts).
// Loaded with either of them, never with the creator's first open.
import { QUIZ_LANGUAGES, QUIZ_LANGUAGE_OWN_NAMES, type QuizLang } from "@simeonts/quizzard-quiz-core/draft";
import { h } from "../dom/h.ts";

/**
 * The quiz languages in the order the lists show them: Bulgarian first, as since the AI form came in (2026-11-28), then
 * the others in the list's order — English, German (languages G-03: a new language joins at the end, nothing moves).
 */
const LANGUAGE_CHOICES: readonly QuizLang[] = ["bg", ...QUIZ_LANGUAGES.filter((code) => code !== "bg")];

/**
 * Draws the list of quiz languages, each under its own name and marked with its `lang`.
 * @param language - the language selected at first
 * @param props - its class and `data-*` hook
 */
export function quizLanguageSelect(language: QuizLang, props: Readonly<Record<string, string>>): HTMLSelectElement {
  const options = LANGUAGE_CHOICES.map((code) => h("option", { value: code, lang: code }, QUIZ_LANGUAGE_OWN_NAMES[code]));
  const element = h("select", { ...props }, ...options);
  element.value = language;
  return element;
}
