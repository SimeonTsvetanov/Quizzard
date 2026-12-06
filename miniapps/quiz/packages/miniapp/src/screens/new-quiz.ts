// "New quiz" (design research 2026-12-05, Top 10 #4): one press makes a quiz with its first round and
// first question and opens that question's editor with the question field focused — not a quiz on
// zeros. The quiz is held, not stored: the editor saves at the first change, so a new quiz left
// untouched (Back, Home, a closed tab) never reaches the library and needs no delete or Undo.
import { startQuiz } from "@simeonts/quizzard-quiz-core";
import type { Route } from "../app/routes.ts";
import type { App } from "../app/state.ts";
import { isWide } from "./common.ts";

/**
 * Returns the first of `base`, "`base` 2", "`base` 3" … that is not taken.
 * @param base - the default name, e.g. "New quiz"
 * @param taken - the names already in the library
 */
export function freeName(base: string, taken: Iterable<string>): string {
  const names = new Set(taken);
  if (!names.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const name = `${base} ${String(n)}`;
    if (!names.has(name)) return name;
  }
}

/** The ids of a started quiz: the quiz, its first round and that round's first question. */
export interface StartIds {
  readonly quiz: string;
  readonly round: string;
  readonly question: string;
}

/**
 * Returns the screens put in the history under a new quiz's editor, so that Back and "Done" walk up as
 * if the round had been opened by hand: on a phone the quiz, then its round; on a wide screen the round,
 * which is a pane of the quiz there (screens/round-moves.ts `openRound`).
 * @param ids - the started quiz
 * @param wide - whether the two-pane layout is on
 */
export function startEntries(ids: StartIds, wide: boolean): readonly Route[] {
  const round: Route = { screen: "round", quiz: ids.quiz, round: ids.round };
  return wide ? [round] : [{ screen: "quiz", quiz: ids.quiz }, round];
}

/**
 * Starts a new quiz and opens the editor of its first question, the question field focused.
 * @param app - the mounted creator, on its library
 */
export function startNewQuiz(app: App): void {
  // A second press while the editor is still loading would start another quiz on top of this one.
  if (app.current !== null) return;
  const lines = app.library === null || app.library === "error" ? [] : app.library;
  const started = startQuiz({
    name: freeName(app.t("library.newName"), lines.map((line) => line.name)),
    roundName: app.t("round.defaultName", { n: 1 }),
    language: app.lang,
    now: new Date().toISOString(),
  }, app.env);
  if (!started) return;
  const { quiz, roundId, questionId } = started;
  // Held as the open quiz (app/open-quiz.ts finds it open and reads nothing); `app.change` stores it with the first edit.
  app.current = { quiz, media: [] };
  app.media.hold(quiz.id, new Map());
  app.view.swept.add(quiz.id);
  app.view.lastRound = roundId;
  app.view.drafts.clear();
  for (const route of startEntries({ quiz: quiz.id, round: roundId, question: questionId }, isWide())) app.nav.push(route);
  app.go({ screen: "editor", quiz: quiz.id, question: questionId }, "push", '[data-focus="prompt"]');
}
