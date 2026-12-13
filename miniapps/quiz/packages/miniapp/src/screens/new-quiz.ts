// A quiz made by hand (DECISIONS 2026-12-13; until then "New quiz" opened the first question at once, 2026-12-06):
// the "New quiz" window (new-quiz-window.ts) asks for its name and language, and Create makes it here — empty, stored
// at once, because Create is an explicit act; the window's second step gives it its first round. Loaded with the
// window, never with the first open.
import { type Quiz, type QuizLang, type Round, addRound, createQuiz as createEmptyQuiz, playedRounds, renameQuiz, setQuizLanguage } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { openQuiz } from "../app/open-quiz.ts";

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

/**
 * Returns the name a new quiz is made with: what was typed without the spaces around it, or the default name when
 * nothing is left (an emptied field).
 * @param typed - the window's name field
 * @param fallback - the free default name the field started with
 */
export function chosenName(typed: string, fallback: string): string {
  const name = typed.trim();
  return name === "" ? fallback : name;
}

/** What the window's first step asks. */
export interface NewQuizChoice {
  readonly name: string;
  readonly language: QuizLang;
}

/**
 * Makes an empty quiz, stores it and opens it for the window's next step (`app.current`; the screen stays the library
 * until the window ends).
 * @param app - the mounted creator
 * @param choice - the name and the language chosen in the window
 * @returns the stored quiz, or `null` when the browser did not store it (a toast has said so)
 */
export async function createQuiz(app: App, choice: NewQuizChoice): Promise<Quiz | null> {
  const made = createEmptyQuiz({ name: choice.name, language: choice.language, now: new Date().toISOString() }, app.env);
  try {
    const quiz = await app.store.put(made);
    app.context.storage.notifySaved();
    return (await openQuiz(app, quiz.id)) && !app.signal.aborted ? quiz : null;
  } catch {
    if (!app.signal.aborted) app.context.shell.toast(app.t("notSaved"), { tone: "error" });
    return null;
  }
}

/**
 * Keeps a changed name or language of the quiz the window made (its first step again, after Back).
 * @param app - the mounted creator, the new quiz open
 * @param choice - what the first step says now
 */
export function keepChoice(app: App, choice: NewQuizChoice): void {
  const quiz = app.current?.quiz;
  if (quiz) app.change(setQuizLanguage(renameQuiz(quiz, choice.name), choice.language));
}

/**
 * Gives the new quiz a standard "Round 1" when it has no round yet: the window closed before its kind was chosen, so
 * the quiz's page shows where the questions go — nothing half made, nothing unasked.
 * @param app - the mounted creator, the new quiz open
 * @returns the quiz's first round
 */
export function ensureFirstRound(app: App): Round | undefined {
  const quiz = app.current?.quiz;
  if (!quiz) return undefined;
  const rounds = app.env.registries.rounds;
  const first = playedRounds(quiz, rounds)[0];
  if (first) return first;
  const next = addRound(quiz, app.t("round.defaultName", { n: 1 }), app.env);
  app.change(next);
  return playedRounds(next, rounds)[0];
}
