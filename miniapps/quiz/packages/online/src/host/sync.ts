// The host's side is declarative (online ARCHITECTURE §6): after every change of the game, what the room should know is
// read from the game and compared with what it was last told — the show, the lock, each seat's result, the teams' names
// — and only a difference becomes a frame. So a reconnection replays nothing, and a reload sends only what the room's
// picture lacks. A game that stopped being online (by hand, closed) lets the room go.
import { type HostSeat, resultFrames } from "@simeonts/quizzard-quiz-online-core";
import type { GameState } from "@simeonts/quizzard-quiz-player/kit";
import { type Online, onlineOf } from "./game/model.ts";
import { resultsOf } from "./game/results.ts";
import { isSameShown, lockOf, phoneQuestionOf, showOf, shownKeyOf } from "./game/show.ts";
import { type Live, applyAll, hold, release, send } from "./live.ts";

/** The show: sent when it differs from what the room shows; the final screen also ends the room (once). */
function syncShow(live: Live, state: GameState): void {
  const show = showOf(state, live.options.quiz);
  if (show === null) return;
  const key = shownKeyOf(show);
  if (live.shown === null || !isSameShown(live.shown, key)) {
    send(live, { t: "show", show });
    live.shown = key;
  }
  if (show.at === "end" && !live.ended) {
    send(live, { t: "end" });
    live.ended = true;
  }
}

/**
 * The lock: the room freezes the answers of the question the game stopped taking. A question no phone can answer was
 * never asked of them, so it freezes empty at once, here.
 */
function syncLock(live: Live, state: GameState): void {
  const q = lockOf(state);
  if (q === null || q === live.locked) return;
  live.locked = q;
  if (phoneQuestionOf(live.options.quiz, q) === null) applyAll(live, [{ type: "frozen", q, by: {} }]);
  else send(live, { t: "lock", q });
}

/** Each seat's result, when it is new or changed; as few frames as the size limit allows. */
function syncResults(live: Live, state: GameState): void {
  for (const [q, bySeat] of resultsOf(state, { quiz: live.options.quiz, labels: live.options.labels })) {
    const changed = Object.entries(bySeat).filter(([seat, result]) => live.results.get(`${q}/${seat}`) !== JSON.stringify(result));
    if (changed.length === 0) continue;
    for (const frame of resultFrames(Object.fromEntries(changed), live.model.n + 1)) send(live, { t: "result", to: frame.to });
    for (const [seat, result] of changed) live.results.set(`${q}/${seat}`, JSON.stringify(result));
  }
}

/**
 * Forgets what one seat was told of its results, so the next sync tells it again: its phone came (back) into the room,
 * which relays a result to the phones connected then and keeps none (SPEC O4) — a phone that reloaded after the reveal
 * gets its result this way.
 * @param live - the attached player's link
 * @param seat - the seat that came in
 */
export function forgetResults(live: Live, seat: number): void {
  for (const key of [...live.results.keys()]) if (key.endsWith(`/${String(seat)}`)) live.results.delete(key);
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
  // Away, nothing is queued: the room's picture after the reconnect says what it has, and this runs again then.
  if (live.model.link !== "on") return;
  syncSeats(live, state, online);
  syncShow(live, state);
  syncLock(live, state);
  syncResults(live, state);
}
