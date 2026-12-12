// The reducer's game-wide settings and the new game (game/step.ts maps them): all sound off or on, and "Start the game
// again". Pure, like the rest of the reducer.
import { RESTING_PLAYBACK } from "@simeonts/quizzard-quiz-core/play";
import { withShootout } from "./shootout-step.ts";
import { type GameState, freshTimer } from "./state.ts";

/**
 * All sound off or on (C-14): on is saved as `true`, off leaves `mute` out. The audience's window sends moves too and the
 * channel checks only their type: anything but a boolean changes nothing.
 */
export function setMute(state: GameState, action: { readonly value: unknown }): GameState {
  const { value } = action;
  if (typeof value !== "boolean" || (state.mute === true) === value) return state;
  if (value) return { ...state, mute: true };
  const on: { -readonly [K in keyof GameState]: GameState[K] } = { ...state };
  delete on.mute;
  return on;
}

/** A new game with the same teams: back to the title, every score and tiebreak mark cleared. */
export function restart(state: GameState): GameState {
  return { ...withShootout(state, undefined), index: 0, step: 0, scores: {}, bonus: {}, winner: null, timer: freshTimer(0), media: RESTING_PLAYBACK, curtain: null };
}
