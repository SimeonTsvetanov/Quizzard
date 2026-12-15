/**
 * `@simeonts/quizzard-quiz-online/host` — the host's side of "Play online" (docs/online/ARCHITECTURE.md §1–§3, §6): the
 * `Online` part of a game, the reducer that wraps the player's (`onlineMove`), the room's events (`onlineStep`), one
 * question's points for a phone, the saved part, what the phones are shown (`showOf`) and told (`resultsOf`), and the
 * session that speaks to the room — together `onlineExtension`. The views, the bar's face and the lobby come in later
 * tasks. Loaded lazily, after "Play online" (or before the player, for a saved game that is online).
 */
import type { GameState, PlayerExtension, SavedPart, Step } from "@simeonts/quizzard-quiz-player/kit";
import type { Kinds, OnlineAction } from "./game/model.ts";
import { onlineMove } from "./game/move.ts";
import { onlineStep } from "./game/online.ts";
import { type SavedOptions, readHostKey, savedPart } from "./game/saved.ts";
import type { SessionOptions } from "./live.ts";
import { type OpenOutcome, createSession } from "./session.ts";

export { EMPTY_SHEET, asTeam, fold, onlineOf, sheetOf, withOnline } from "./game/model.ts";
export type { FrozenAnswers, Kinds, LobbySeat, Online, OnlineAction, OnlineRules, OpenQuestion, Phase } from "./game/model.ts";
export { onlineMove } from "./game/move.ts";
export { onlineStep } from "./game/online.ts";
export { questionPoints } from "./game/points.ts";
export { readHostKey, savedPart, type SavedOptions } from "./game/saved.ts";
export { type ResultLabels, type ResultRules, type SeatResults, resultsOf } from "./game/results.ts";
export { type ShownKey, isSameShown, lockOf, phoneQuestionOf, pictureKeyOf, showOf, shownKeyOf } from "./game/show.ts";
export type { SessionOptions } from "./live.ts";
export { HOST_DOWN_MAX_BYTES, type OpenOutcome, type Session, createSession } from "./session.ts";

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

/** What the player gets for a game that may be played online, and the tap of "Play online". */
export interface OnlineExtension extends Required<Pick<PlayerExtension, "step" | "saved" | "attach">> {
  /** Opens a room for the attached player's game (the button's tap). Never throws. */
  open(): Promise<OpenOutcome>;
}

/**
 * Returns the player extension of "Play online": the online game's reducer and saved part with the host key (read back
 * from a saved game, so a reload takes its room back), and the session with the room.
 * @param options - the quiz, the room server, the game's language, the result words and the page's services
 */
export function onlineExtension(options: SessionOptions): OnlineExtension {
  let key: string | null = null;
  const game = gameExtension({ quiz: options.quiz, key: () => key });
  const session = createSession(options, {
    apply: (state, action) => game.apply(state, action),
    key: () => key,
    setKey: (given) => { key = given; },
  });
  return {
    step: (inner) => game.step(inner),
    saved: {
      write: (state) => game.saved.write(state),
      read: (state, saved) => {
        key = readHostKey(saved);
        return game.saved.read(state, saved);
      },
    },
    attach: (host) => session.attach(host),
    open: () => session.open(),
  };
}
