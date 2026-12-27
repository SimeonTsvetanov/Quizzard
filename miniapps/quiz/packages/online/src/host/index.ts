/**
 * `@simeonts/quizzard-quiz-online/host` — the host's side of "Play online" (docs/online/ARCHITECTURE.md §1–§3, §6): the
 * `Online` part of a game, the reducer that wraps the player's (`onlineMove`), the room's events (`onlineStep`), one
 * question's points for a phone, the saved part, what the phones are shown (`showOf`) and told (`resultsOf`), the
 * session that speaks to the room, the lobby and the stage's row of who has answered (views/), the marking of the
 * answers (`markingModel` → `markingStage` / `markingCard`, `checkingStage` for the audience; ON-07a) on the reveal in the
 * game (`gameMarking`, `markOfGroup`; ON-07b), the bar's face and the
 * lost room's banner — together `onlineExtension`; `audienceExtension` for the room's big screen. Loaded lazily, after
 * "Play online" (or before the player, for a saved game that is online), with its stylesheet (styles/index.css).
 */
import type { ExtensionHost, GameState, PlayerExtension, SavedPart, Step } from "@simeonts/quizzard-quiz-player/kit";
import type { Kinds, OnlineAction } from "./game/model.ts";
import { onlineMove } from "./game/move.ts";
import { onlineStep } from "./game/online.ts";
import { type SavedOptions, readHostKey, savedPart } from "./game/saved.ts";
import type { SessionOptions } from "./live.ts";
import { type OpenOutcome, createSession } from "./session.ts";
import { onlineOf } from "./game/model.ts";
import { hostWords } from "./i18n/index.ts";
import { type ChromeParts, askCloseRoom, attachChrome, isInLobby, leaveLobby } from "./views/chrome.ts";
import { onlineFace } from "./views/face.ts";
import type { HostUi } from "./views/host-ui.ts";
import { lateInvite } from "./views/invite.ts";
import { hostRoot } from "./views/parts.ts";
import { onlineViews } from "./views/registry.ts";

export { EMPTY_SHEET, asTeam, fold, onlineOf, sheetOf, withOnline } from "./game/model.ts";
export type { FrozenAnswers, Kinds, LastMarked, LobbySeat, Online, OnlineAction, OnlineRules, OpenQuestion, Phase, RoundSheet } from "./game/model.ts";
export { onlineMove } from "./game/move.ts";
export { onlineStep } from "./game/online.ts";
export { questionPoints } from "./game/points.ts";
export { isRevealHeld, markOfGroup, revealedQuestion, unmarkedOn } from "./game/marking.ts";
export { readHostKey, savedPart, type SavedOptions } from "./game/saved.ts";
export { type ResultLabels, type ResultRules, type SeatResults, resultsOf } from "./game/results.ts";
export { phoneQuestionOf } from "./game/phone-question.ts";
export { receiptsOf } from "./game/round-sheet.ts";
export { type ShownKey, isLastLock, isSameShown, lockOf, pictureKeyOf, showOf, shownKeyOf } from "./game/show.ts";
export type { SessionOptions } from "./live.ts";
export { HOST_DOWN_MAX_BYTES, type OpenOutcome, type Session, createSession } from "./session.ts";
export { LOCK_WAIT_MS } from "./lock-wait.ts";
export { HOST_WORDS, type HostWords, fill, hostWords } from "./i18n/index.ts";
export { type AnsweredModel, type AnsweredTeam, answeredModel } from "./views/answered-model.ts";
export { AWAY_AGAIN_MS, AWAY_GRACE_MS, type AwayWatch, awayWatch } from "./views/away.ts";
export { TEAMS_SCREEN, onlineFace } from "./views/face.ts";
export { COPIED_MS } from "./views/invite.ts";
export { INVITED_NAME_MAX, type Invitation, inviteText, takesLateTeam } from "./views/invite-model.ts";
export type { HostMark, HostUi, QrCode } from "./views/host-ui.ts";
export { type LobbyModel, type LobbyRow, closeText, lobbyModel, pinGroups, typedAddress } from "./views/lobby-model.ts";
export { type LastMark, type MarkingInput, type MarkingModel, type MarkingRow, type MarkingStep, type MarkingTeam, type RowState, type TeamPoints, isWaiting, markingFace, markingModel } from "./views/marking-model.ts";
export { type MarkingBlock, type MarkingParts, markingBlock } from "./views/marking.ts";
export type { AnswerGroup, ItemMember } from "@simeonts/quizzard-quiz-online-core";
export { type MarkingRules, gameMarking, markingKey } from "./views/marking-game.ts";
export { type CheckingParts, type MarkingView, type RoomFacts, checkingStage, markingCard, markingStage, roomCard } from "./views/marking-view.ts";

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

/** What the player gets for a game that may be played online, the tap of "Play online", and the page's Back. */
export interface OnlineExtension extends Required<Pick<PlayerExtension, "step" | "saved" | "attach" | "views" | "face" | "endCue" | "menu">> {
  /** Opens a room for the attached player's game (the button's tap). Never throws. */
  open(): Promise<OpenOutcome>;
  /**
   * The page's Back in the lobby: asks whether to close the room and closes it on yes (resolves `true` = leave Play).
   * `null` outside the lobby: the player's own Back applies.
   */
  leave(): Promise<boolean> | null;
}

/** What "Play online" is built with: the session's options and the page's parts of the views. */
export interface OnlineOptions extends SessionOptions, Omit<HostUi, "act"> {
  /** Leaves Play at once (the creator's own exit, after the room was closed); left out = ✕ is the player's alone. */
  readonly exit?: (() => void) | undefined;
}

/**
 * Returns the player extension of "Play online": the online game's reducer and saved part with the host key (read back
 * from a saved game, so a reload takes its room back), the session with the room, the lobby and the stage's views, the
 * bar's main button, and the window's parts (leaving the lobby, the lost room).
 * @param options - the quiz, the room server, the game's language, the result words, the page's services and parts
 */
export function onlineExtension(options: OnlineOptions): OnlineExtension {
  let key: string | null = null;
  let host: ExtensionHost | null = null;
  const game = gameExtension({ quiz: options.quiz, key: () => key });
  const session = createSession(options, {
    apply: (state, action) => game.apply(state, action),
    key: () => key,
    setKey: (given) => { key = given; },
  });
  const words = hostWords(options.lang);
  const ui: HostUi = { ...pageUi(options), ...(options.share === undefined ? {} : { share: options.share }), act: (action) => { session.act([action]); } };
  const stall = { onStall: (listener: (isStalled: boolean) => void) => session.onStall(listener), retry: () => { session.retry(); } };
  const parts = (attached: ExtensionHost): ChromeParts => ({ host: attached, quiz: options.quiz, words, ui, act: (action) => { session.act([action]); }, exit: options.exit, stall });
  return {
    step: (inner) => {
      const wrapped = game.step(inner);
      return (state, action, kinds, quiz) => {
        // Back from the lobby asks first (H2c): a dialog cannot open inside a move, so the move waits for the answer.
        if (action.type === "back" && host !== null && isInLobby(state) && hostRoot() !== null) {
          const attached = host;
          queueMicrotask(() => { leaveLobby(parts(attached), action); });
          return state;
        }
        return wrapped(state, action, kinds, quiz);
      };
    },
    saved: {
      write: (state) => game.saved.write(state),
      read: (state, saved) => {
        key = readHostKey(saved);
        return game.saved.read(state, saved);
      },
    },
    attach: (attached) => {
      host = attached;
      const detach = session.attach(attached);
      const chrome = attachChrome(parts(attached));
      return () => {
        chrome();
        detach();
        if (host === attached) host = null;
      };
    },
    views: (views) => onlineViews(views, ui),
    face: (state) => onlineFace(state, words, { quiz: options.quiz, labels: options.labels }),
    endCue: onlineEndCue,
    menu: ({ env, state }) => lateInvite(env, state, ui),
    open: () => session.open(),
    leave: () => (host !== null && isInLobby(host.getState()) ? askCloseRoom(parts(host)) : null),
  };
}

/** The page's parts every window's views draw with, without the ones it left out. */
function pageUi(options: Omit<HostUi, "act" | "share">): Omit<HostUi, "act" | "share"> {
  return { ...(options.qr === undefined ? {} : { qr: options.qr }), ...(options.mark === undefined ? {} : { mark: options.mark }) };
}

/** "The round is over…" after "Time is up" in an online game, where no team holds a pen; else the player's own. */
function onlineEndCue(state: GameState, lang: string): string | null {
  return onlineOf(state) === undefined ? null : hostWords(lang).endCue;
}

/**
 * Returns the extension of the audience's window of an online game: the same lobby and row of who has answered as the
 * host's stage, without the host's controls (only `views` is used there).
 * @param ui - the page's QR code and marks
 */
export function audienceExtension(ui: Omit<HostUi, "act" | "share">): Pick<PlayerExtension, "views" | "endCue"> {
  const shown = pageUi(ui);
  return { views: (views) => onlineViews(views, shown), endCue: onlineEndCue };
}
