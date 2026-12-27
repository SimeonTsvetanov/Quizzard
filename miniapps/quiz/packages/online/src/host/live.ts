// One attached player's link to its room (online ARCHITECTURE §6): the running game, the socket, the host's link model
// (online-core `hostModel`: running numbers, the frames not yet acknowledged) and what the room is known to show, plus
// the two ways the session changes things — a numbered frame to the room, the room's news into the game. Used by
// session.ts and sync.ts.
import { HOST_START, type HostIntent, type HostModel, type HostUp, PROTOCOL, type Lang, hostModel } from "@simeonts/quizzard-quiz-online-core";
import type { ExtensionHost, GameState, SoloQuiz } from "@simeonts/quizzard-quiz-player/kit";
import type { Fetch, SocketLike, Transport } from "../link/index.ts";
import type { OnlineAction } from "./game/model.ts";
import type { ResultLabels } from "./game/results.ts";
import type { ShownKey } from "./game/show.ts";

/** What the session is built with: the quiz, where the rooms are, the game's language and the page's services. */
export interface SessionOptions {
  readonly quiz: SoloQuiz;
  /** The room server's origin (`https://rooms.quizmage.com`). */
  readonly rooms: string;
  /** The site's address without a trailing slash: phones join at `${site}/join#<PIN>`. */
  readonly site: string;
  /** The game's language: the phones are shown in it. */
  readonly lang: Lang;
  /** "True", "False" and the number format in the game's language, for the right answers the phones get. */
  readonly labels: ResultLabels;
  /**
   * Whether the teams may answer a round's earlier questions until its questions are left (docs/online/EARLIER-ANSWERS.md):
   * `"round"`, in a room that can keep the round's sheet. Left out = `"off"`.
   */
  readonly earlierAnswers?: "round" | "off" | undefined;
  /** Holds the app's automatic updates while a room is open; returns the release. Left out = nothing to hold. */
  readonly holdUpdates?: (() => () => void) | undefined;
  /** Opens a socket; left out = the browser's `WebSocket`. */
  readonly createSocket?: ((url: string) => SocketLike) | undefined;
  /** Left out = the browser's `fetch`. */
  readonly fetch?: Fetch | undefined;
  /** Random numbers in [0, 1) for the reconnects' jitter; left out = `Math.random`. */
  readonly random?: (() => number) | undefined;
}

/** What the session needs of the online game: the room's events applied with the player's reducer, and the host key. */
export interface SessionGame {
  apply(state: GameState, action: OnlineAction): GameState;
  key(): string | null;
  setKey(key: string): void;
}

/** One attached player and its room. */
export interface Live {
  readonly host: ExtensionHost;
  readonly options: SessionOptions;
  readonly game: SessionGame;
  transport: Transport | null;
  model: HostModel;
  /** The version the room speaks (its picture's `v`). */
  v: number;
  /** Whether the room keeps a round's sheet (its picture's `sheet`): one that does not knows no `receipt`. */
  keepsSheet: boolean;
  /** The round's sheet the room keeps, by its key, as it last said; `null` = none, or told that it is over. */
  sheet: string | null;
  /** What the room shows, as last sent or read from its picture; `null` = not known. */
  shown: ShownKey | null;
  /** The question a `lock` was last sent for. */
  locked: string | null;
  /** Whether `end` was sent (or the room has ended). */
  ended: boolean;
  /** Each result sent, by `<question>/<seat>`, as JSON: a seat is told again only when its result changed. */
  readonly results: Map<string, string>;
  /** Each seat's receipt sent, as JSON: a seat is told again only when it changed. */
  readonly receipts: Map<number, string>;
  /** Each seat's new name (or `null` = removed) sent and not yet seen in the room's seats. */
  readonly seats: Map<number, string | null>;
  /** The release of the update hold while a room is open. */
  release: (() => void) | null;
  /** The wait for the room's answers to the question locked last (lock-wait.ts); `null` = none. */
  lockWait: LockWait | null;
  /** Whether the host has been told that the room does not answer the lock. */
  stalled: boolean;
  /** Tells the session's listeners when {@link Live.stalled} changes. */
  readonly onStall: (isStalled: boolean) => void;
}

/** A wait for the room's answers to a lock: the question, whether the lock went out again, and the timer if one runs. */
export interface LockWait {
  readonly q: string;
  readonly resent: boolean;
  readonly timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Returns a new link for an attached player: no socket yet, nothing known of the room.
 * @param host - the running player
 * @param options - the session's options
 * @param game - the online game's reducer and key
 * @param onStall - told when the room stops or starts answering a lock again
 */
export function newLive(host: ExtensionHost, options: SessionOptions, game: SessionGame, onStall: (isStalled: boolean) => void): Live {
  return { host, options, game, transport: null, model: HOST_START, v: PROTOCOL, keepsSheet: false, sheet: null, shown: null, locked: null, ended: false, results: new Map(), receipts: new Map(), seats: new Map(), release: null, lockWait: null, stalled: false, onStall };
}

/**
 * Sends frames the link model let out, in the room's version.
 * @param live - the link
 * @param frames - in order
 */
export function flush(live: Live, frames: readonly HostUp[]): void {
  for (const frame of frames) live.transport?.send(frame, live.v);
}

/**
 * Sends one move to the room with the next running number.
 * @param live - the link
 * @param intent - the move, without its number
 */
export function send(live: Live, intent: HostIntent): void {
  const stepped = hostModel(live.model, { type: "send", intent });
  live.model = stepped.model;
  flush(live, stepped.send);
}

/**
 * Applies the room's events to the game, in order, and makes the result the game once (one save, one draw).
 * @param live - the link
 * @param actions - the events
 */
export function applyAll(live: Live, actions: readonly OnlineAction[]): void {
  const before = live.host.getState();
  const after = actions.reduce((state, action) => live.game.apply(state, action), before);
  if (after !== before) live.host.adopt(after);
}

/** Holds the app's updates while the room is open (once). */
export function hold(live: Live): void {
  if (live.release === null && live.options.holdUpdates) live.release = live.options.holdUpdates();
}

/** Ends the update hold, if any. */
export function release(live: Live): void {
  live.release?.();
  live.release = null;
}
