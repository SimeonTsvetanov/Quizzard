// The host's player in a game played alone (SOLO-SPEC S2, S5, S11): which screens it passes over as a wide stage does,
// the game it starts with, and which moves it writes to storage at once. Kept apart from player.ts, which wires them.
import { startAt } from "./game/create.ts";
import { EXTENSIBLE } from "./game/extensible.ts";
import { restore } from "./game/save.ts";
import type { SoloQuiz } from "./game/solo.ts";
import { markingRound } from "./game/solo-screen.ts";
import { withSoloPoints } from "./game/solo-step.ts";
import type { GameAction, GameState } from "./game/state.ts";
import type { InnerOptions } from "./player-types.ts";

/**
 * Whether the screen on show passes over its upright parts as a wide stage does: the host panel, a wide stage, and
 * the score screen of a round played alone and scored from its marks — one list on every stage (views/solo-score.ts).
 * @param state - the game
 * @param solo - the quiz as the solo moves read it
 * @param isWide - whether the window shows every part at once (the host panel, a wide stage)
 */
export function passesUpright(state: GameState, solo: SoloQuiz, isWide: boolean): boolean {
  return isWide || markingRound(state, solo) !== undefined;
}

/**
 * The game a player starts with: a saved one continued (or a new one), at the screen asked for. A player that takes
 * another's place goes on with its game as it is — never through storage, which keeps neither a running timer nor a
 * break and may not be there at all (an exported page); a solo game's points are read again in the new language. A
 * restored game gets the extension's saved part back (PlayerExtension.saved) before it moves to the screen asked for;
 * a new game, also one that stands in for a save that could not be read, never does.
 * @param fresh - a new game of the quiz
 * @param load - reads what storage keeps (anything); asked only when no game is handed over
 * @param solo - the quiz as the solo moves read it, in the player's language
 * @param options - the player's options: the game handed over, the screen to start at, the extension
 */
export function firstGame(fresh: GameState, load: () => unknown, solo: SoloQuiz, options: Pick<InnerOptions, "resume" | "startAt" | "extension">): GameState {
  if (options.resume) return withSoloPoints(options.resume.state, solo);
  const saved = load();
  const restored = restore(fresh, saved, solo);
  // A save the player could not read (`restore` gave the new game back) has no part of the extension's either: read
  // onto the new game, it would graft a saved game's online part onto teams that never played it.
  const part = EXTENSIBLE && restored !== fresh ? options.extension?.saved : undefined;
  return startAt(part ? part.read(restored, saved) : restored, options.startAt, solo);
}

/**
 * Whether a move is written to storage at once: every move but a tick on the same screen — unless that tick made an
 * answer final (the time ran out), so a reload never opens it again (S2).
 * @param before - the game before the move
 * @param next - the game after it
 * @param action - the move
 */
export function isSavedAtOnce(before: GameState, next: GameState, action: GameAction): boolean {
  return action.type !== "tick" || next.index !== before.index || next.solo !== before.solo;
}
