// What is selected in the workspace IS the route: `editor` = a question, `round` = a round, `quiz` = nothing yet (a quiz
// without a round). Selecting takes the history entry on show (app/moves.ts), so Back always leaves for the library, and a
// window made narrower shows the same thing in the phone's steps. What was open last is remembered for this visit of the page.
import { type Quiz, findQuestion, findRound, playedRounds } from "@simeonts/quizzard-quiz-core";
import { type DeskRoute, isDeskRoute } from "../../app/room.ts";
import type { App } from "../../app/state.ts";
import { enterQuestion } from "../question-moves.ts";

/** Where a question stood: when it is deleted, the one that took its place is selected. */
interface Stand {
  readonly round: string;
  readonly index: number;
}

/** What was selected last in each quiz, for as long as the page lives. */
const lastSelected = new Map<string, { readonly route: DeskRoute; readonly stand: Stand | null }>();

/** The rounds unfolded in each quiz's outline, for as long as the page lives: back from Preview or Play it looks as it was left. */
const unfolded = new Map<string, Set<string>>();

/**
 * The rounds whose questions the outline of a quiz shows; the caller adds and removes.
 * @param quizId - the quiz
 */
export function unfoldedRounds(quizId: string): Set<string> {
  const kept = unfolded.get(quizId) ?? new Set<string>();
  unfolded.set(quizId, kept);
  return kept;
}

/** The round a selected thing belongs to: the question's, or the round itself. */
function roundIdOf(quiz: Quiz, route: DeskRoute): string | null {
  if (route.screen === "round") return route.round;
  return route.screen === "editor" ? (findQuestion(quiz, route.question)?.round.id ?? null) : null;
}

/** The route when what it names is still in the quiz. */
function existing(quiz: Quiz, route: DeskRoute): DeskRoute | null {
  const isThere = (route.screen === "round" && findRound(quiz, route.round) !== undefined) || (route.screen === "editor" && findQuestion(quiz, route.question) !== undefined);
  return isThere ? route : null;
}

/** After the selected question is gone: the one now in its place, else the one before it, else its round. */
function afterGone(quiz: Quiz, stand: Stand | null): DeskRoute | null {
  const round = stand ? findRound(quiz, stand.round) : undefined;
  if (!stand || !round) return null;
  const next = round.questions[stand.index] ?? round.questions.at(-1);
  return next ? { screen: "editor", quiz: quiz.id, question: next.id } : { screen: "round", quiz: quiz.id, round: round.id };
}

/** Where a quiz opens: what was open last in this visit, else its first question, else its first round, else nothing. */
function opening(app: App, quiz: Quiz): DeskRoute {
  const last = lastSelected.get(quiz.id);
  const again = last ? existing(quiz, last.route) : null;
  if (again) return { ...again }; // a new object is another visit (app/mount.ts `show`)
  const shown = app.view.lastRound === null ? undefined : findRound(quiz, app.view.lastRound);
  if (shown) return { screen: "round", quiz: quiz.id, round: shown.id };
  const first = playedRounds(quiz, app.env.registries.rounds).flatMap((round) => round.questions)[0];
  if (first) return { screen: "editor", quiz: quiz.id, question: first.id };
  const round = quiz.rounds[0];
  return round ? { screen: "round", quiz: quiz.id, round: round.id } : { screen: "quiz", quiz: quiz.id };
}

/**
 * Makes the route name something that is in the quiz — picks what a quiz opens with, and what follows a deleted
 * selection — and remembers it.
 * @param app - the mounted creator, on a screen of this quiz
 * @param quiz - the open quiz
 * @returns the route the workspace shows; `app.route` and the history entry name it too
 */
export function settleSelection(app: App, quiz: Quiz): DeskRoute {
  const asked = isDeskRoute(app.route) ? app.route : { screen: "quiz" as const, quiz: quiz.id };
  const last = lastSelected.get(quiz.id);
  const route = existing(quiz, asked) ?? (asked.screen === "editor" ? afterGone(quiz, last?.stand ?? null) : null) ?? opening(app, quiz);
  if (route !== app.route) {
    app.route = route;
    app.nav.replace(route);
    app.view.drafts.clear();
  }
  const found = route.screen === "editor" ? findQuestion(quiz, route.question) : undefined;
  lastSelected.set(quiz.id, { route, stand: found ? { round: found.round.id, index: found.index } : null });
  app.view.lastRound = roundIdOf(quiz, route) ?? app.view.lastRound;
  return route;
}

/**
 * The round the selected thing belongs to, as it is now; `undefined` in a quiz without a round.
 * @param app - the mounted creator
 */
export function selectedRound(app: App): ReturnType<typeof findRound> {
  const quiz = app.current?.quiz;
  const id = quiz && isDeskRoute(app.route) ? roundIdOf(quiz, app.route) : null;
  return quiz && id !== null ? findRound(quiz, id) : undefined;
}

/**
 * Selects a question.
 * @param app - the mounted creator
 * @param id - the question
 * @param focus - what to focus; the form's title by default, so the change is announced
 */
export function selectQuestion(app: App, id: string, focus: string | null = null): void {
  enterQuestion(app, id, "replace", focus);
}

/**
 * Selects a round.
 * @param app - the mounted creator
 * @param id - the round
 * @param focus - what to focus; the form's title by default
 */
export function selectRound(app: App, id: string, focus: string | null = null): void {
  if (!app.current) return;
  app.view.drafts.clear();
  app.open({ screen: "round", quiz: app.current.quiz.id, round: id }, "replace", focus);
}
