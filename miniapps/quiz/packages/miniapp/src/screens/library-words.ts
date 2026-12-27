// How a quiz of the library is named and measured in words: on its card (library-card.ts) and in the list behind the
// card's "…" (library-moves.ts).
import type { App } from "../app/state.ts";
import { wholeMinutes } from "../format.ts";
import type { QuizSummary } from "../storage/store.ts";

/**
 * The quiz's name, or that it has none.
 * @param app - gives the translator
 * @param line - the quiz's line
 */
export function quizNameOf(app: App, line: QuizSummary): string {
  return line.name.trim() === "" ? app.t("library.unnamed") : line.name;
}

/**
 * "3 rounds · 15 questions · 9 min" — or why the quiz cannot be opened.
 * @param app - gives the translator
 * @param line - the quiz's line
 */
export function quizSizeText({ t }: Pick<App, "t">, line: QuizSummary): string {
  if (line.problem !== undefined) return t(line.problem === "newer" ? "library.newer" : "library.damaged");
  return [t("count.rounds", { count: line.rounds }), t("count.questions", { count: line.questions }), t("count.minutes", { count: wholeMinutes(line.seconds) })].join(" · ");
}
