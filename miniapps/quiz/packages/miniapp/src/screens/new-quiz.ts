// A quiz made by hand (DECISIONS 2026-12-13; until then "New quiz" opened the first question at once, 2026-12-06):
// the "New quiz" window (new-quiz-window.ts) asks for its name and language, and Create makes it here — one empty
// "Round 1", stored at once, because Create is an explicit act. Loaded with the window, never with the first open.
import { type Quiz, type QuizLang, startQuiz } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";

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

/** What the window's Create makes. */
export interface NewQuizChoice {
  readonly name: string;
  readonly language: QuizLang;
}

/** A quiz made and stored by {@link createQuiz}, and its one round. */
export interface CreatedQuiz {
  readonly quiz: Quiz;
  readonly roundId: string;
}

/**
 * Makes a quiz with one empty standard round in the app's words ("Round 1") and stores it.
 * @param app - the mounted creator
 * @param choice - the name and the language chosen in the window
 * @returns the stored quiz, or `null` when the browser did not store it (a toast has said so)
 */
export async function createQuiz(app: App, choice: NewQuizChoice): Promise<CreatedQuiz | null> {
  const started = startQuiz({ name: choice.name, roundName: app.t("round.defaultName", { n: 1 }), language: choice.language, now: new Date().toISOString() }, app.env);
  if (!started) return null;
  try {
    const quiz = await app.store.put(started.quiz);
    app.context.storage.notifySaved();
    return { quiz, roundId: started.roundId };
  } catch {
    if (!app.signal.aborted) app.context.shell.toast(app.t("notSaved"), { tone: "error" });
    return null;
  }
}
