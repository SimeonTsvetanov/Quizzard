// Playing alone, which screen takes what (SOLO-SPEC S2, S6, §8 P1, P3): the questions a screen asks, whether the screen
// on show takes a question's answer, and the round whose answers it marks with those still to mark. Pure; read by the
// reducer (solo-step.ts), the player (player-solo.ts) and the views.
import { type Registry, type Round, unmarked } from "@simeonts/quizzard-quiz-core/play";
import { type ScreenKind, screenKinds } from "./kinds.ts";
import { type SoloQuiz, isClosed, isLocked, isScoredFromMarks, isSoloQuestion } from "./solo.ts";
import type { GameState } from "./state.ts";

/**
 * The questions screen `index` asks that take answers in this game (S2, §8 P1): its own question on a question screen
 * (never the shootout's), or every question of its round on a screen that asks them all at once (the Golden pyramid's)
 * — each only in a round scored from marks.
 * @param state - the game
 * @param index - the screen
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function askedOn(state: GameState, index: number, quiz: SoloQuiz, kinds: Registry<ScreenKind> = screenKinds): readonly string[] {
  const screen = state.screens[index];
  const kind = screen === undefined || screen.shootout === true ? undefined : kinds.get(screen.screen);
  if (screen === undefined || kind === undefined) return [];
  let ids: readonly string[] = [];
  if (kind.asksRound === true && screen.roundId !== undefined) ids = quiz.rounds.get(screen.roundId)?.questions.map((question) => question.id) ?? [];
  else if (kind.isQuestion === true && screen.questionId !== undefined) ids = [screen.questionId];
  return ids.filter((id) => isSoloQuestion(state, id, quiz));
}

/**
 * Whether the screen on show takes the answer to a question (S2, §8 P3): a solo game, a screen that asks it
 * ({@link askedOn}), the answer not final, and its time not run out — a timer `done` or `cue`; one never started, or
 * no timer, takes it.
 * @param state - the game
 * @param questionId - the question
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function takesAnswer(state: GameState, questionId: string, quiz: SoloQuiz, kinds: Registry<ScreenKind> = screenKinds): boolean {
  if (isLocked(state, questionId) || !askedOn(state, state.index, quiz, kinds).includes(questionId)) return false;
  return state.timer.status !== "done" && state.timer.status !== "cue";
}

/**
 * The round whose answers are marked on the screen on show: a solo game on the score entry (not the shootout's) of a
 * round scored from marks.
 * @param state - the game
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function markingRound(state: GameState, quiz: SoloQuiz, kinds: Registry<ScreenKind> = screenKinds): Round | undefined {
  const screen = state.screens[state.index];
  if (screen?.roundId === undefined || screen.shootout === true || kinds.get(screen.screen)?.isScoreEntry !== true) return undefined;
  return isScoredFromMarks(state, screen.roundId, quiz) ? quiz.rounds.get(screen.roundId) : undefined;
}

/**
 * The typed answers of the score screen on show that still need the person's mark (S6), in the round's order; none
 * elsewhere, and none in a closed round, whose marks can no longer change (§7). While there is one, "next" does not
 * leave the screen.
 * @param state - the game
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function unmarkedHere(state: GameState, quiz: SoloQuiz, kinds: Registry<ScreenKind> = screenKinds): readonly string[] {
  const round = markingRound(state, quiz, kinds);
  return round && !isClosed(state, round.id) ? unmarked(round, state.solo?.answers ?? {}, state.solo?.marks ?? {}, quiz.rules, state.solo?.itemMarks) : [];
}
