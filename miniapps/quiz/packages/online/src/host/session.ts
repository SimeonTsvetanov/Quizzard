// The host's session with its room (online ARCHITECTURE §6 steps 1–2, "The host reloads mid-question", "The host is
// offline"): "Play online" opens a room (`POST /rooms`), the game becomes online at once (PIN, join address — saved, so
// a reload finds the room again) and a socket says `host { key }`; the room's whole picture, then each of its frames,
// become the online game's events; every change of the game is told back (sync.ts). A reloaded game that is online
// takes its room back with the key from the saved game. The `attach` part of the player extension.
import { type FrozenSet, HOST_FRAME_MAX_BYTES, type HostDown, type HostPicture, type HostUp, PROTOCOL, type Received, SHEET_MAX_BYTES, SPOKEN_VERSIONS, hostModel } from "@simeonts/quizzard-quiz-online-core";
import type { ExtensionHost } from "@simeonts/quizzard-quiz-player/kit";
import { type CreateResult, createRoom, socketTransport } from "../link/index.ts";
import { type OnlineAction, onlineOf } from "./game/model.ts";
import { pictureKeyOf, shownKeyOf } from "./game/show.ts";
import { type Live, type SessionGame, type SessionOptions, applyAll, flush, hold, newLive, release } from "./live.ts";
import { stopLockWait } from "./lock-wait.ts";
import { forgetResults, forgetTold, retryShowAndLock, sync } from "./sync.ts";

/**
 * The longest frame the room sends the host: a picture or a frozen set carries at most one phone frame's answer per seat
 * and question of a round (its whole sheet), plus the rest of a host frame's worth.
 */
export const HOST_DOWN_MAX_BYTES = SHEET_MAX_BYTES + HOST_FRAME_MAX_BYTES;

/** What a tap on "Play online" came to: the room is open (or already was), why not, or the player was gone meanwhile. */
export type OpenOutcome = CreateResult["kind"] | "detached";

/** The session: attached to each running player, and the way to open its room. */
export interface Session {
  /** `PlayerExtension.attach`: takes the room back when the game is online already; returns the cleanup. */
  attach(host: ExtensionHost): () => void;
  /** Opens a room for the attached player's game. Never throws. */
  open(): Promise<OpenOutcome>;
  /** Applies the host's online choices (rename, remove, close, by hand) to the attached player's game; none attached = nothing. */
  act(actions: readonly OnlineAction[]): void;
  /**
   * Follows whether a held move waits on a room that does not answer its lock (lock-wait.ts): `true` once the host should
   * be told, `false` once that is over. Returns the stop.
   */
  onStall(listener: (isStalled: boolean) => void): () => void;
  /** "Try again": the show and the lock go out once more to the attached player's room. */
  retry(): void;
}

/** The teams of the lobby whose phones left while this end was away: the room lists them no more. */
function leftLobby(live: Live, picture: HostPicture): readonly OnlineAction[] {
  const lobby = onlineOf(live.host.getState())?.lobby ?? [];
  return lobby.filter((entry) => !picture.seats.some(({ seat }) => seat === entry.seat)).map((entry): OnlineAction => ({ type: "seat", ...entry, state: "gone" }));
}

/** The room's whole picture as the online game's events: link on, its seats, who answered, the frozen set. */
function pictureActions(picture: HostPicture, earlierAnswers: SessionOptions["earlierAnswers"]): readonly OnlineAction[] {
  const seats = picture.seats.map((seat): OnlineAction => ({ type: "seat", ...seat }));
  const open = picture.open;
  const answered = open === undefined ? [] : open.answered.map((seat): OnlineAction => ({ type: "answered", q: open.q, seat }));
  const frozen = picture.frozen === undefined ? [] : frozenActions(picture.frozen);
  return [{ type: "link", link: "on", earlier: earlierAnswers === "round" && picture.sheet === true }, ...seats, ...answered, ...frozen];
}

/**
 * What a lock froze as the online game's events: a round's sheet as one; else the other questions' answers first, the
 * open one's last (it moves on).
 */
function frozenActions(frozen: FrozenSet): readonly OnlineAction[] {
  if (frozen.round !== undefined) return [{ type: "gathered", set: frozen }];
  return [...(frozen.more ?? []), frozen].map(({ q, by }): OnlineAction => ({ type: "frozen", q, by }));
}

/**
 * Takes the room's picture: what it shows and has frozen replaces what this end remembered, then the game follows. After
 * a time away (`isBack`) the phones are told again what the room only relays: which of them came in meanwhile, and so
 * missed it, no picture says.
 */
function pictured(live: Live, picture: HostPicture, { isBack, resent }: { readonly isBack: boolean; readonly resent: readonly HostUp[] }): void {
  if (SPOKEN_VERSIONS.includes(picture.v)) live.v = picture.v;
  live.keepsSheet = picture.sheet === true;
  live.sheet = picture.frozen?.round ?? null;
  if (isBack) forgetTold(live);
  live.shown = pictureKeyOf(picture);
  // A round's sheet takes answers after a lock too, so a lock this end still waits for goes out again (it gathers them).
  live.locked = picture.state === "locked" && picture.frozen?.round === undefined ? (picture.frozen?.q ?? null) : null;
  live.ended = picture.state === "ended";
  live.seats.clear();
  // Frames the room had not applied went out again (link model): what they show is what the room will show.
  for (const frame of resent) if (frame.t === "show") live.shown = shownKeyOf(frame.show);
  // Those that left go first: a full lobby has a place for the ones that came.
  applyAll(live, [...leftLobby(live, picture), ...pictureActions(picture, live.options.earlierAnswers)]);
}

/** One frame of the room: the link model first, then its news for the game. */
function heard(live: Live, received: Received<HostDown>): void {
  const isBack = live.model.link === "waiting";
  const stepped = hostModel(live.model, { type: "down", frame: received });
  live.model = stepped.model;
  flush(live, stepped.send);
  const message = received.message;
  switch (message.t) {
    case "room":
      pictured(live, message.picture, { isBack, resent: stepped.send });
      break;
    case "seat":
      if (message.state === "in") forgetResults(live, message.seat);
      applyAll(live, [{ type: "seat", seat: message.seat, name: message.name, hero: message.hero, state: message.state }]);
      break;
    case "answered":
      applyAll(live, [{ type: "answered", q: message.q, seat: message.seat }]);
      break;
    case "answers":
      live.sheet = message.round ?? null;
      applyAll(live, frozenActions(message));
      break;
    case "bye":
      // Gone for good (its time is up): the game goes on as a game on this device. Replaced or of another version: the
      // room lives on elsewhere, this device is simply away from it.
      applyAll(live, [message.why === "expired" ? { type: "closed" } : { type: "link", link: "away" }]);
      break;
    case "ack":
      break; // the link model has taken it off its outbox
    default:
      break;
  }
  sync(live);
}

/** Opens the socket to the game's room and keeps it open. Without a PIN or a key there is no way back in: away. */
function connect(live: Live): void {
  const pin = onlineOf(live.host.getState())?.pin;
  const key = live.game.key();
  if (pin === undefined || key === null) {
    applyAll(live, [{ type: "link", link: "away" }]);
    return;
  }
  const url = `${live.options.rooms.replace(/^http/, "ws")}/rooms/${pin}/socket`;
  live.transport = socketTransport(url, {
    onOpen: () => {
      const stepped = hostModel(live.model, { type: "connect", key });
      live.model = stepped.model;
      // The first frame is the key, in our own version: the room answers in its own.
      for (const frame of stepped.send) live.transport?.send(frame, PROTOCOL);
    },
    onMessage: (received) => { heard(live, received); },
    onLink: (link) => {
      if (link === "on") return; // "on" only once the room's picture has come (pictureActions)
      live.model = hostModel(live.model, { type: "drop" }).model;
      applyAll(live, [{ type: "link", link: "away" }]);
    },
  }, { direction: "hostDown", maxBytes: HOST_DOWN_MAX_BYTES, createSocket: live.options.createSocket, random: live.options.random });
}

/** Opens a room for the game on show: the game is online from the room's answer on, then the socket follows. */
async function openRoom(live: Live, isCurrent: () => boolean): Promise<OpenOutcome> {
  if (onlineOf(live.host.getState()) !== undefined) return "ok";
  const { rooms, lang, site } = live.options;
  const result = await createRoom(rooms, { v: PROTOCOL, lang }, live.options.fetch);
  if (result.kind !== "ok") return result.kind;
  // The player was stopped while the room opened: nothing holds the key, so the room is left to expire.
  if (!isCurrent()) return "detached";
  live.game.setKey(result.key);
  applyAll(live, [{ type: "opened", pin: result.pin, joinUrl: `${site}/join#${result.pin}`, lang }, { type: "link", link: "away" }]);
  connect(live);
  return "ok";
}

/**
 * Returns the host's session with its room.
 * @param options - the quiz, the room server, the game's language, the words of the results and the page's services
 * @param game - the online game's reducer and the host key
 */
export function createSession(options: SessionOptions, game: SessionGame): Session {
  let current: Live | null = null;
  const stallListeners = new Set<(isStalled: boolean) => void>();
  const tellStall = (isStalled: boolean): void => { for (const listener of stallListeners) listener(isStalled); };
  return {
    attach(host) {
      const live = newLive(host, options, game, tellStall);
      current = live;
      const stop = host.onChange(() => { sync(live); });
      if (onlineOf(host.getState()) !== undefined) {
        hold(live);
        connect(live);
      }
      return () => {
        stop();
        if (current === live) current = null;
        stopLockWait(live);
        live.transport?.close();
        live.transport = null;
        release(live);
      };
    },
    open() {
      const live = current;
      return live === null ? Promise.resolve("detached") : openRoom(live, () => current === live);
    },
    act(actions) {
      if (current !== null) applyAll(current, actions);
    },
    onStall(listener) {
      stallListeners.add(listener);
      return () => { stallListeners.delete(listener); };
    },
    retry() {
      if (current !== null) retryShowAndLock(current);
    },
  };
}
