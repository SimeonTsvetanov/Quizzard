// The end of a round whose answers are still open is the host's (docs/online/EARLIER-ANSWERS.md E3): the game's own step
// after a question's time goes on to the round's next question, never out of the round — the teams catch up on the
// earlier questions exactly then. A whole-round screen (a Golden pyramid's) keeps its clock, which ends it. Pure; used by
// move.ts, and by the host's window to say what it waits for.
import { type GameAction, type GameState, peekNext, screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { type OnlineRules, onlineOf } from "./model.ts";
import { sheetQuestion } from "./round-sheet.ts";

type RoundRules = Pick<OnlineRules, "quiz" | "kinds">;

/**
 * Returns whether "next" from the screen on show leaves the questions of a round the teams may still answer.
 * @param state - the online game
 * @param rules - the quiz and the screen kinds
 */
function endsRound(state: GameState, rules: RoundRules): boolean {
  if (sheetQuestion(state, rules) === undefined) return false;
  const ahead = peekNext(state, rules.kinds ?? screenKinds);
  return ahead.index !== state.index && sheetQuestion(ahead, rules) === undefined;
}

/**
 * Returns whether the game stands on the last question of an open round with its time up: the teams still catch up, and
 * the next move is the host's.
 * @param state - the online game
 * @param rules - the quiz and the screen kinds
 */
export function waitsForHost(state: GameState, rules: RoundRules): boolean {
  return state.curtain === null && state.timer.status === "done" && onlineOf(state)?.phase === "open" && endsRound(state, rules);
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
