// Starting Play, and the check before a quiz is played or exported (UX review S9): a question
// without a text or an answer would stand on the projector as "…". When some are unfinished the
// creator says how many, lists them with a way to each, and lets the person go on anyway.
import { type Quiz, unfinishedQuestions } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";

/** What is about to happen to the quiz. */
export type Launch = "play" | "export";

/**
 * Runs `go` at once for a finished quiz; else asks first, with the list of unfinished questions.
 * @param app - the mounted creator
 * @param what - playing or exporting (the words of the question)
 * @param go - what to do when the quiz is finished or the person goes on anyway
 * @param quiz - the quiz, when that is not the open one (a card of the library)
 */
export function checkUnfinished(app: App, what: Launch, go: () => void, quiz: Quiz | undefined = app.current?.quiz): void {
  const list = quiz ? unfinishedQuestions(quiz, app.env.registries) : [];
  if (!quiz || list.length === 0) {
    go();
    return;
  }
  void import("./unfinished.ts").then(({ askUnfinished }) => { if (!app.signal.aborted) askUnfinished(app, quiz, list, what, go); }).catch(() => { if (!app.signal.aborted) go(); });
}

/**
 * Opens Play — at the place the game is, or at a round or question ("Play from here").
 * @param app - the mounted creator
 * @param from - the id of the round or question to start at
 */
export function playQuiz(app: App, from?: string): void {
  const quiz = app.current?.quiz;
  if (!quiz) return;
  // The start of a game is a break: the host may carry a waiting new version on it (DECISIONS 2026-12-15); a reload lands
  // on Play, which continues a saved game or starts a new one — as it does in this page.
  checkUnfinished(app, "play", () => { app.open({ screen: "play", quiz: quiz.id, ...(from === undefined ? {} : { from }) }); });
}
