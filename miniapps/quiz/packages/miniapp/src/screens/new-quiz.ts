// A quiz made by hand (DECISIONS 2026-12-13; until then "New quiz" opened the first question at once, 2026-12-06):
// the "New quiz" window (new-quiz-window.ts) asks for its name and language, and Create makes it here — stored at once
// with a standard "Round 1" (core `startQuiz`), because Create is an explicit act and a quiz left at any moment must
// still show where its questions go; the window's second step keeps that round or swaps it for a special one. Loaded
// with the window, never with the first open.
import { type Quiz, type QuizLang, type Round, dropBlankRound, playedRounds, renameQuiz, setQuizLanguage, startQuiz } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { openQuiz } from "../app/open-quiz.ts";
import type { RoundKindUi } from "../round-kinds-ui.ts";
import { type QuizWords, withKindRound } from "./round-chooser.ts";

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
 * Makes the quiz with its standard "Round 1" and stores it; nothing is opened yet ({@link openCreated}).
 * @param app - the mounted creator
 * @param choice - the name and the language chosen in the window
 * @returns the stored quiz, or `null` when the browser did not store it (a toast has said so)
 */
export async function createQuiz(app: App, choice: NewQuizChoice): Promise<Quiz | null> {
  const made = startQuiz({ name: choice.name, language: choice.language, roundName: app.t("round.defaultName", { n: 1 }), now: new Date().toISOString() }, app.env);
  try {
    const quiz = await app.store.put(made);
    app.context.storage.notifySaved();
    return app.signal.aborted ? null : quiz;
  } catch {
    if (!app.signal.aborted) app.context.shell.toast(app.t("notSaved"), { tone: "error" });
    return null;
  }
}

/**
 * Opens the stored new quiz for the window's next step (`app.current`; the screen stays the library until the window
 * ends). It is never stored twice: when it cannot be opened, a toast (inside the window) says the quiz is kept and
 * the window's button tries again.
 * @param app - the mounted creator
 * @param quiz - the quiz {@link createQuiz} stored
 * @returns whether it is open
 */
export async function openCreated(app: App, quiz: Quiz): Promise<boolean> {
  const isOpen = await openQuiz(app, quiz.id);
  if (app.signal.aborted) return false;
  if (!isOpen) app.context.shell.toast(app.t("library.notOpened"), { tone: "error" });
  return isOpen;
}

/**
 * Keeps a changed name or language of the quiz the window made (its first step again, after Back).
 * @param app - the mounted creator
 * @param quizId - the window's quiz: nothing changes while another one (or none) is open
 * @param choice - what the first step says now
 */
export function keepChoice(app: App, quizId: string, choice: NewQuizChoice): void {
  const quiz = app.current?.quiz;
  if (quiz?.id === quizId) app.change(setQuizLanguage(renameQuiz(quiz, choice.name), choice.language));
}

/**
 * Returns the open quiz's first played round: the new quiz's "Round 1", or the round chosen at the window's second step.
 * @param app - the mounted creator, the new quiz open
 */
export function firstRound(app: App): Round | undefined {
  const quiz = app.current?.quiz;
  return quiz ? playedRounds(quiz, app.env.registries.rounds)[0] : undefined;
}

/** What {@link chooseFirstKind} needs. */
export interface FirstKind {
  readonly kind: RoundKindUi;
  /** The new quiz's "Round 1" as Create stored it. */
  readonly blank: Round;
  /** The quiz's words, loaded before the step was shown. */
  readonly words: QuizWords;
}

/**
 * The window's second step: the standard kind keeps "Round 1"; a special one takes its place, while it is untouched —
 * one round in the quiz either way.
 * @param app - the mounted creator, the new quiz open
 * @param first - the kind chosen, the quiz's "Round 1" and its words
 * @returns the quiz's first round now, `undefined` when nothing could be made
 */
export function chooseFirstKind(app: App, first: FirstKind): Round | undefined {
  const quiz = app.current?.quiz;
  if (!quiz) return undefined;
  if (first.kind.fixed === undefined) return firstRound(app);
  const made = withKindRound(app, dropBlankRound(quiz, first.blank), { kind: first.kind, words: first.words });
  return made && app.change(made.quiz) ? made.round : undefined;
}
