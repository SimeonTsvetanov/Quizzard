// The host's window around the online views (online SPEC O1, O8, B1; screens H2c, H3b, H6): leaving the lobby asks
// first and closes the room; the lost connection's banner after a few seconds away, with "Wait" and "Go on with points
// by hand", and the same banner when the room does not answer a lock, with "Try again"; the lock on the bar's "Close
// the question" and "Close the round", and the line over the bar at a round's end (round-note.ts). Uses the player's own dialog (`confirmDialog`); host only —
// the audience's window has none of it.
import { type ExtensionHost, type GameAction, type SoloQuiz, confirmDialog } from "@simeonts/quizzard-quiz-player/kit";
import { type OnlineAction, onlineOf } from "../game/model.ts";
import type { HostWords } from "../i18n/index.ts";
import { awayWatch } from "./away.ts";
import { TEAMS_SCREEN } from "./face.ts";
import type { HostUi } from "./host-ui.ts";
import { closeText } from "./lobby-model.ts";
import { hostRoot } from "./parts.ts";
import { watchRoundEnd } from "./round-note.ts";

/** What the window's parts need: the running player, the words, the page's marks, the online game's choices. */
export interface ChromeParts {
  readonly host: ExtensionHost;
  readonly quiz: SoloQuiz;
  readonly words: HostWords;
  readonly ui: HostUi;
  /** Applies the host's online choices to the game. */
  readonly act: (action: OnlineAction) => void;
  /** Leaves Play at once (the creator's own exit); left out = ✕ is left to the player. */
  readonly exit?: (() => void) | undefined;
  /** The room's silence after a lock (the session's); left out = no banner for it. */
  readonly stall?: StallParts | undefined;
}

/** What the banner of an unanswered lock needs from the session. */
export interface StallParts {
  /** Follows whether the host should be told; returns the stop. */
  readonly onStall: (listener: (isStalled: boolean) => void) => () => void;
  /** "Try again": the show and the lock go out once more. */
  readonly retry: () => void;
}

/**
 * Whether the game is online and waits in its lobby on the teams screen.
 * @param state - the game
 */
export function isInLobby(state: ReturnType<ExtensionHost["getState"]>): boolean {
  return onlineOf(state)?.phase === "lobby" && state.screens[state.index]?.screen === TEAMS_SCREEN;
}

/**
 * Asks whether to close the room (H2c) and closes it on "Close the room": the room is told (`close`), the game is
 * today's from here. Outside the lobby there is nothing to ask.
 * @param parts - the window's parts
 * @returns `true` when the lobby may be left
 */
export function askCloseRoom(parts: ChromeParts): Promise<boolean> {
  const online = onlineOf(parts.host.getState());
  const root = hostRoot();
  if (online?.phase !== "lobby" || root === null) return Promise.resolve(true);
  const { words } = parts;
  return confirmDialog({ root, title: words.closeTitle, text: closeText(online.lobby.length, words), confirm: words.closeRoom, cancel: words.cancel, isMild: true }).then((isConfirmed) => {
    if (isConfirmed) parts.act({ type: "closed" });
    return isConfirmed;
  });
}

/**
 * Asks before a move leaves the lobby (Back, from the bar or its key): on "Close the room" the room is closed and the
 * move is made.
 * @param parts - the window's parts
 * @param action - the move that was held
 */
export function leaveLobby(parts: ChromeParts, action: GameAction): void {
  void askCloseRoom(parts).then((isLeft) => { if (isLeft) parts.host.dispatch(action); });
}

/** The player's ✕: on the bar, and in its menu. */
const EXIT_CONTROLS = '[data-control="exit"], [data-menu="exit"]';

/** ✕ in the lobby asks to close the room (instead of the player's "Leave the game?"), then leaves Play at once. */
function watchExit(parts: ChromeParts): () => void {
  const exit = parts.exit;
  if (exit === undefined) return () => undefined;
  const onClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target.closest(EXIT_CONTROLS) : null;
    if (target === null || !isInLobby(parts.host.getState()) || hostRoot()?.contains(target) !== true) return;
    event.stopImmediatePropagation();
    // The menu closes first, as its own ✕ does: the question is not asked over it.
    target.closest("dialog")?.close();
    void askCloseRoom(parts).then((isLeft) => { if (isLeft) exit(); });
  };
  // The capture phase: before the bar's own button asks its question.
  document.addEventListener("click", onClick, { capture: true });
  return () => { document.removeEventListener("click", onClick, { capture: true }); };
}

/** The banner of a lost room (H6): "Wait" lets it go for a while, the other button plays on by hand. */
function watchLink(parts: ChromeParts): () => void {
  let shown: HTMLDialogElement | null = null;
  const watch = awayWatch(() => {
    const root = hostRoot();
    if (root === null) return;
    const { words } = parts;
    const asked = confirmDialog({ root, title: words.lostTitle, text: words.lostText, confirm: words.byHand, cancel: words.wait, isMild: true });
    // Because confirmDialog appends its dialog at once: kept to close it if the room comes back first.
    const dialog = root.lastElementChild instanceof HTMLDialogElement ? root.lastElementChild : null;
    shown = dialog;
    void asked.then((isByHand) => {
      if (shown !== dialog) return; // closed because the room came back
      shown = null;
      if (isByHand) parts.act({ type: "byHand" });
      else watch.dismiss();
    });
  }, () => {
    const dialog = shown;
    shown = null;
    dialog?.close();
  });
  const follow = (): void => { watch.update(onlineOf(parts.host.getState())?.link === "away"); };
  const stop = parts.host.onChange(follow);
  follow();
  return () => {
    stop();
    watch.stop();
  };
}

/**
 * The banner of a lock the room did not answer, sent twice with the link on (host/lock-wait.ts): the lost room's banner
 * with its own words — "Try again" sends the show and the lock once more, the other button plays on by hand; it goes when
 * the answers come.
 */
function watchStall(parts: ChromeParts): () => void {
  const stall = parts.stall;
  if (stall === undefined) return () => undefined;
  let shown: HTMLDialogElement | null = null;
  const show = (): void => {
    const root = hostRoot();
    if (root === null || shown !== null) return;
    const { words } = parts;
    const asked = confirmDialog({ root, title: words.stuckTitle, text: words.stuckText, confirm: words.byHand, cancel: words.tryAgain, isMild: true });
    // Because confirmDialog appends its dialog at once: kept to close it if the answers come first.
    const dialog = root.lastElementChild instanceof HTMLDialogElement ? root.lastElementChild : null;
    shown = dialog;
    void asked.then((isByHand) => {
      if (shown !== dialog) return; // closed because the answers came
      shown = null;
      if (isByHand) parts.act({ type: "byHand" });
      else stall.retry();
    });
  };
  const hide = (): void => {
    const dialog = shown;
    shown = null;
    dialog?.close();
  };
  return stall.onStall((isStalled) => { if (isStalled) show(); else hide(); });
}

/** The bar's "Close the question" or "Close the round" with the lock of the screens on paper (H3b): the player's icons have none. */
function watchLock(parts: ChromeParts): () => void {
  const mark = parts.ui.mark;
  if (mark === undefined) return () => undefined;
  return parts.host.onChange(() => {
    const next = hostRoot()?.querySelector('[data-control="next"]');
    const name = next?.getAttribute("aria-label");
    const isClosing = name === parts.words.closeQuestion || name === parts.words.closeRound;
    if (!next || !isClosing || next.querySelector("[data-online-mark]") !== null) return;
    const lock = mark("lock");
    lock.setAttribute("data-online-mark", "");
    next.querySelector("svg")?.replaceWith(lock);
  });
}

/**
 * Attaches the host window's online parts to a running player.
 * @param parts - the window's parts
 * @returns the cleanup
 */
export function attachChrome(parts: ChromeParts): () => void {
  const stops = [watchExit(parts), watchLink(parts), watchStall(parts), watchLock(parts), watchRoundEnd(parts.host, parts.quiz, parts.words)];
  return () => { for (const stop of stops) stop(); };
}
