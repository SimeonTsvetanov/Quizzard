// Whether anybody has touched a question yet (WORKSPACE.md §4): an untouched one is "empty", never told off as "not
// finished" — a dot, a badge or "2 to finish" is only for something the person already began. Play and Export still
// count every unfinished question (launch.ts).
import { type Answer, type Question, type Quiz, type Round, type Unfinished, unfinishedQuestions } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";

/** An answer without its ids, to compare it with the one its type starts with. */
function bare(answer: Answer | undefined): string {
  return JSON.stringify(answer, (key, value: unknown) => (key === "id" ? undefined : value));
}

/**
 * Tells whether a question has anything of its own: a text, a file, a file it waits for, or something in its answer.
 * @param app - gives the registries
 * @param question - the question
 */
export function isBegun(app: App, question: Question): boolean {
  if (question.prompt.trim() !== "" || question.media !== undefined || question.wanted !== undefined) return true;
  const blank = app.env.registries.answers.get(question.answer.type)?.defaults(() => "");
  return bare(question.answer) !== bare(blank);
}

/**
 * The questions somebody began and has not finished, in play order.
 * @param app - gives the registries
 * @param quiz - the quiz
 */
export function begunUnfinished(app: App, quiz: Quiz): readonly Unfinished[] {
  return unfinishedQuestions(quiz, app.env.registries).filter(({ question }) => isBegun(app, question));
}

/**
 * How many questions of a round somebody began and has not finished.
 * @param app - gives the registries
 * @param quiz - the quiz the round is in
 * @param round - the round
 */
export function begunCount(app: App, quiz: Quiz, round: Round): number {
  return begunUnfinished(app, quiz).filter((one) => one.round.id === round.id).length;
}
