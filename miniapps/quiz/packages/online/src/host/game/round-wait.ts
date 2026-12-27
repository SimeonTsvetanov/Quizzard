// The end of a round whose answers are still open is the host's (docs/online/EARLIER-ANSWERS.md E3): the game's own step
// after a question's time goes on to the round's next question, never out of the round — the teams catch up on the
// earlier questions exactly then. A whole-round screen (a Golden pyramid's) keeps its clock, which ends it. Pure; used by
// move.ts, and by the host's window to say what the press closes.
import { type GameAction, type GameState, peekNext, screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { type OnlineRules, type RoundSheet, onlineOf } from "./model.ts";
import { liveSheet } from "./round-sheet.ts";
import { askedAt } from "./settle.ts";

type RoundRules = Pick<OnlineRules, "quiz" | "kinds">;

/**
 * Returns whether a move leaves the questions of the round on the live sheet (EARLIER-ANSWERS.md E3), so the sheet is shut:
 * it goes to a screen that asks none of them. A question screen of the round does not, also when its question was closed
 * before (on an earlier sheet of the round, §8): the one left can be shown again. A whole round's one screen is left for good.
 * @param after - the game after the move
 * @param sheet - the live sheet
 * @param rules - the quiz and the screen kinds
 */
export function leavesRound(after: GameState, sheet: RoundSheet, rules: RoundRules): boolean {
  return sheet.whole === true || after.screens[after.index]?.roundId !== sheet.round || askedAt(after, after.index, rules).length === 0;
}

/**
 * Returns whether "next" from the screen on show ends a round the teams may still answer, asked one question at a time —
 * also from a question of it that was closed before, while the round's sheet is not on show.
 * @param state - the online game
 * @param rules - the quiz and the screen kinds
 */
export function endsRound(state: GameState, rules: RoundRules): boolean {
  const online = onlineOf(state);
  const sheet = online === undefined ? undefined : liveSheet(online);
  if (sheet === undefined || sheet.whole === true) return false;
  const ahead = peekNext(state, rules.kinds ?? screenKinds);
  return ahead.index !== state.index && leavesRound(ahead, sheet, rules);
}

/**
 * Returns a move's result with the game's own step held where it would end an open round: the time is up and the
 * question stays, as in a round the host moves on by hand. Every other move is returned as it is.
 * @param before - the online game before the move
 * @param after - the player's own result of it
 * @param action - the move
 * @param rules - the quiz and the screen kinds
 */
export function withRoundKept(before: GameState, after: GameState, action: GameAction, rules: RoundRules): GameState {
  if (action.type !== "tick") return after;
  const isMoved = after.index !== before.index;
  // Asked as the countdown to the step begins, so the stage never announces an end that does not come; and at the step
  // itself, for a countdown that was already running (a saved game).
  const isDue = isMoved || (after.timer.status === "cue" && before.timer.status !== "cue");
  const stays = isMoved ? before : after;
  if (!isDue || !endsRound(stays, rules)) return after;
  return { ...stays, timer: { ...stays.timer, status: "done", leftMs: 0, cueMs: 0 } };
}
