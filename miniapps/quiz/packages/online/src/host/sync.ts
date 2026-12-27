// The host's side is declarative (online ARCHITECTURE §6): after every change of the game, what the room should know is
// read from the game and compared with what it was last told — the show, the lock, each seat's result, the teams' names
// — and only a difference becomes a frame. So a reconnection replays nothing, and a reload sends only what the room's
// picture lacks. A game that stopped being online (by hand, closed) lets the room go.
import { HOST_FRAMES_PER_WINDOW, type HostSeat, receiptFrames, resultFrames } from "@simeonts/quizzard-quiz-online-core";
import type { GameState } from "@simeonts/quizzard-quiz-player/kit";
import { type Online, onlineOf } from "./game/model.ts";
import { phoneQuestionOf } from "./game/phone-question.ts";
import { resultsOf } from "./game/results.ts";
import { receiptsOf } from "./game/round-sheet.ts";
import { isLastLock, isSameShown, lockOf, showOf, shownKeyOf } from "./game/show.ts";
import { type Live, applyAll, hold, release, send } from "./live.ts";
import { awaitLock, retryLock, stopLockWait } from "./lock-wait.ts";

/**
 * The show: sent when it differs from what the room shows. The final screen also ends the room, once while it stays on
 * show; a show of anything else opens an ended room again (the room's rule), so reaching the final screen again — after
 * "Back to where I was", Back or a jump — ends it again. The phones meanwhile show what the stage shows. After "Start the
 * game again" the show also says that the old game's sheet is over: no receipt of it will come, and a phone that reloads
 * would wait for one.
 */
function syncShow(live: Live, state: GameState): void {
  const show = showOf(state, live.options.quiz, { labels: live.options.labels });
  if (show === null) return;
  const key = shownKeyOf(show);
  const isOver = live.keepsSheet && live.sheet !== null && show.at !== "question" && onlineOf(state)?.sheet === undefined;
  if (isOver || live.shown === null || !isSameShown(live.shown, key)) {
    send(live, { t: "show", show, ...(isOver ? { over: true as const } : {}) });
    live.shown = key;
    if (isOver) live.sheet = null;
  }
  if (show.at !== "end") live.ended = false;
  else if (!live.ended) {
    send(live, { t: "end" });
    live.ended = true;
  }
}

/** The show and the lock go out again: what the room shows and has locked is taken as not known. */
function resend(live: Live): void {
  live.shown = null;
  live.locked = null;
  sync(live);
}

/**
 * The lock: the room freezes the answers of the question the game stopped taking, and the answers are waited for
 * (lock-wait.ts). A question no phone can answer was never asked of them, so it freezes empty at once, here. Nothing to
 * lock forgets the last lock: the same question asked again — after "Start the game again" — is locked again.
 */
function syncLock(live: Live, state: GameState): void {
  const q = lockOf(state);
  if (q === null) {
    live.locked = null;
    stopLockWait(live);
    return;
  }
  if (q !== live.locked) {
    live.locked = q;
    if (phoneQuestionOf(live.options.quiz, q) === null) {
      applyAll(live, [{ type: "frozen", q, by: {} }]);
      return;
    }
    send(live, { t: "lock", q, ...(isLastLock(state) ? { last: true as const } : {}) });
  }
  awaitLock(live, q, () => { resend(live); });
}

/**
 * "Try again" on the banner of an unanswered lock: the show and the lock go out once more.
 * @param live - the attached player's link
 */
export function retryShowAndLock(live: Live): void {
  if (live.model.link === "on") retryLock(live, () => { resend(live); });
}

/** The results the phones may have now ({@link resultsOf}), in the session's words. */
const resultsNow = (live: Live, state: GameState): ReturnType<typeof resultsOf> => resultsOf(state, { quiz: live.options.quiz, labels: live.options.labels });

/** Each seat's result, when it is new or changed; as few frames as the size limit allows. */
function syncResults(live: Live, state: GameState): void {
  for (const [q, bySeat] of resultsNow(live, state)) {
    const changed = Object.entries(bySeat).filter(([seat, result]) => live.results.get(`${q}/${seat}`) !== JSON.stringify(result));
    if (changed.length === 0) continue;
    for (const frame of resultFrames(Object.fromEntries(changed), live.model.n + 1)) send(live, { t: "result", to: frame.to });
    for (const [seat, result] of changed) live.results.set(`${q}/${seat}`, JSON.stringify(result));
  }
}

/**
 * Each seat's receipt of the round just left, when it is new or changed: what this device holds of its answers. A room of
 * before the sheets reads no receipt, and would count it as a bad frame.
 */
function syncReceipts(live: Live, state: GameState): void {
  if (!live.keepsSheet) return;
  const changed = Object.entries(receiptsOf(state)).filter(([seat, receipt]) => live.receipts.get(Number(seat)) !== JSON.stringify(receipt));
  for (const frame of receiptFrames(Object.fromEntries(changed), live.model.n + 1)) send(live, { t: "receipt", to: frame.to });
  for (const [seat, receipt] of changed) live.receipts.set(Number(seat), JSON.stringify(receipt));
}

/**
 * How many `result` frames go out again after a reconnect, at most: half of what the room takes in its window. More at once
 * could close the link (`rate`), and as each reconnect tells again, it would never stay open.
 */
const TOLD_AGAIN_FRAMES = HOST_FRAMES_PER_WINDOW / 2;

/**
 * Forgets what every seat was told, so the next sync tells it again: this end was away, and a phone that came in meanwhile
 * has lost what was relayed to its old page or socket. Of the round's results the newest questions' come first, up to
 * {@link TOLD_AGAIN_FRAMES} — a round of 50 questions whose right answers are a line each stays under it.
 * @param live - the attached player's link
 */
export function forgetTold(live: Live): void {
  live.receipts.clear();
  let frames = 0;
  const kept = [...resultsNow(live, live.host.getState())].reverse().filter(([, bySeat]) => {
    frames += resultFrames(bySeat, 1).length;
    return frames > TOLD_AGAIN_FRAMES;
  });
  for (const key of [...live.results.keys()]) if (!kept.some(([q]) => key.startsWith(`${q}/`))) live.results.delete(key);
}

/**
 * Forgets what one seat was told of its results and its receipt, so the next sync tells it again: its phone came (back) into the room,
 * which relays a result to the phones connected then and keeps none (SPEC O4) — a phone that reloaded after the reveal
 * gets its result this way.
 * @param live - the attached player's link
 * @param seat - the seat that came in
 */
export function forgetResults(live: Live, seat: number): void {
  for (const key of [...live.results.keys()]) if (key.endsWith(`/${String(seat)}`)) live.results.delete(key);
  live.receipts.delete(seat);
}

/** The name each seat should have in the room: the lobby's before Start, the seat's team's after; absent = removed. */
function namesOf(state: GameState, online: Online): ReadonlyMap<number, string> {
  if (online.phase === "lobby") return new Map(online.lobby.map((entry) => [entry.seat, entry.name]));
  return new Map(state.teams.flatMap((team) => {
    const seat = online.seats[team.id];
    return seat === undefined ? [] : [[seat, team.name] as const];
  }));
}

/**
 * One seat of the room against the game: renamed when its team's name changed, removed when its team was (after Start)
 * or when the host removed it from the lobby.
 */
function syncSeat(live: Live, seat: HostSeat, wanted: string | undefined, online: Online): void {
  const target = wanted ?? null;
  // In the lobby a seat the game does not list may simply not have been added yet (away, full): only its name is kept.
  const isKept = target === null && online.phase === "lobby" && online.removed?.includes(seat.seat) !== true;
  if (target === seat.name || isKept || live.seats.get(seat.seat) === target) return;
  live.seats.set(seat.seat, target);
  send(live, target === null ? { t: "seat", seat: seat.seat, remove: true } : { t: "seat", seat: seat.seat, name: target });
}

/** The room's seats in step with the game's teams; a change the room confirmed is forgotten. */
function syncSeats(live: Live, state: GameState, online: Online): void {
  const names = namesOf(state, online);
  for (const [seat, name] of live.seats) {
    const now = live.model.seats.find((entry) => entry.seat === seat);
    if (now === undefined || now.name === name) live.seats.delete(seat);
  }
  for (const seat of live.model.seats) syncSeat(live, seat, names.get(seat.seat), online);
}

/** The room is let go: `close` when it can still be reached, the socket shut, the update hold ended. */
function leave(live: Live): void {
  stopLockWait(live);
  if (live.transport !== null) {
    if (live.model.link === "on") send(live, { t: "close" });
    live.transport.close();
    live.transport = null;
  }
  release(live);
}

/**
 * Tells the room what changed in the game, after every change and after each picture of the room.
 * @param live - the attached player's link
 */
export function sync(live: Live): void {
  const state = live.host.getState();
  const online = onlineOf(state);
  if (online === undefined) {
    leave(live);
    return;
  }
  hold(live);
  // Away, nothing is queued: the room's picture after the reconnect says what it has, and this runs again then. The
  // lost room's banner speaks meanwhile, not the wait for a lock.
  if (live.model.link !== "on") {
    stopLockWait(live);
    return;
  }
  syncSeats(live, state, online);
  syncShow(live, state);
  syncLock(live, state);
  syncReceipts(live, state);
  syncResults(live, state);
}
