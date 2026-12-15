/**
 * `@simeonts/quizzard-quiz-online/host` — the host's side of "Play online" (docs/online/ARCHITECTURE.md §1–§3). For now
 * the online game only: the `Online` part of a game, the reducer that wraps the player's (`onlineMove`), the room's
 * events (`onlineStep`), one question's points for a phone, and the saved part. The views, the bar's face, the buttons
 * under the teams and the session that speaks to the room come in later tasks. Loaded lazily, after "Play online".
 */
import type { GameState, PlayerExtension, SavedPart, Step } from "@simeonts/quizzard-quiz-player/kit";
import type { Kinds, OnlineAction } from "./game/model.ts";
import { onlineMove } from "./game/move.ts";
import { onlineStep } from "./game/online.ts";
import { type SavedOptions, savedPart } from "./game/saved.ts";

export { EMPTY_SHEET, asTeam, fold, onlineOf, sheetOf, withOnline } from "./game/model.ts";
export type { FrozenAnswers, Kinds, LobbySeat, Online, OnlineAction, OnlineRules, OpenQuestion, Phase } from "./game/model.ts";
export { onlineMove } from "./game/move.ts";
export { onlineStep } from "./game/online.ts";
export { questionPoints } from "./game/points.ts";
export { readHostKey, savedPart, type SavedOptions } from "./game/saved.ts";

/** The online game's hooks for the player, and the room's events applied with the reducer the player handed in. */
export interface GameExtension extends Required<Pick<PlayerExtension, "step">> {
  readonly saved: SavedPart;
  /**
   * Applies one of the room's events to a game with the player's own reducer (the one `step` was given); before the
   * player has called `step`, the game is returned as it is.
   */
  apply(state: GameState, action: OnlineAction, kinds?: Kinds): GameState;
}

/**
 * Returns the `step` and `saved` parts of the player extension for a game played online, and `apply` for the room's
 * events.
 * @param options - the quiz and the host key (saved with the game, never in it)
 */
export function gameExtension(options: SavedOptions): GameExtension {
  let inner: Step | undefined;
  return {
    step: (given) => {
      inner = given;
      return onlineMove(given);
    },
    saved: savedPart(options),
    apply: (state, action, kinds) => (inner === undefined ? state : onlineStep(state, action, { inner, quiz: options.quiz, kinds })),
  };
}
