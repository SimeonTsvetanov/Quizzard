// Moving the game to a screen: which screens are shown as things stand, the nearest one in a direction,
// and entering one. Shared by the reducer (step.ts) and the shootout's moves (shootout-step.ts), so
// neither imports the other (TIEBREAK-PLAN §5.4).
import { type Registry, RESTING_PLAYBACK } from "@simeonts/quizzard-quiz-core/play";
import type { ScreenKind } from "./kinds.ts";
import { type GameState, freshTimer } from "./state.ts";

type Kinds = Registry<ScreenKind>;

/**
 * Whether a screen is shown as things stand: it exists and its kind does not pass over it.
 * @param state - the game
 * @param index - the screen
 * @param kinds - the screen kinds
 */
export function isShown(state: GameState, index: number, kinds: Kinds): boolean {
  const screen = state.screens[index];
  return screen !== undefined && !(kinds.get(screen.screen)?.isSkipped?.(state, screen) ?? false);
}

/**
 * The nearest shown screen from `from` (itself included) in a direction.
 * @param state - the game
 * @param from - where to start looking
 * @param direction - 1 = on, -1 = back
 * @param kinds - the screen kinds
 * @returns its index; `null` at the end of the list
 */
export function seek(state: GameState, from: number, direction: 1 | -1, kinds: Kinds): number | null {
  for (let index = from; index >= 0 && index < state.screens.length; index += direction) {
    if (isShown(state, index, kinds)) return index;
  }
  return null;
}

/**
 * Whether the game runs by itself on a screen: the host's switch is on and the screen's round is not one
 * that is moved on by hand.
 * @param state - the game
 * @param index - the screen; the one on show when left out
 */
export function runsItself(state: GameState, index: number = state.index): boolean {
  return state.auto && state.screens[index]?.manual !== true;
}

/**
 * Shows a screen: its reveals at `step`, its media at rest, nothing covering the stage, its timer
 * full — running only when the game got here by going on, and never on a screen with a clip: there
 * the timer starts with the clip (the clip itself waits for the host, or for the game moving on by itself).
 * @param state - the game
 * @param index - the screen to show
 * @param step - the reveals done on it
 * @param isForward - whether the game got there by going on
 */
export function enter(state: GameState, index: number, step: number, isForward: boolean): GameState {
  const screen = state.screens[index];
  const isRunning = isForward && runsItself(state, index) && screen?.media !== "clip";
  return { ...state, index, step, timer: freshTimer(screen?.seconds ?? 0, isRunning), media: RESTING_PLAYBACK, curtain: null };
}
