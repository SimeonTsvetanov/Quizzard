// What a room does with the host's frames (docs/online/ARCHITECTURE.md §4 "Running numbers", §6 steps 1, 4, 6, 7, 10):
// the key checked once the shell hashed it, then numbered frames applied one after the other — `show` opens and stamps
// the deadline, `lock` freezes, `result` is relayed, `seat` renames or removes, `end` and `close`. Parts of `roomStep`.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { ROOM_AFTER_END_MS } from "./limits.ts";
import type { FrozenQuestion, HostUp, Seat, Show } from "./protocol.ts";
import { SEAT_RENAMES_MAX } from "./room-budget.ts";
import type { ConnectionId, Frozen, RoomData, RoomRow } from "./room-data.ts";
import { retireSeat, seatName } from "./room-seats.ts";
import { forHost } from "./room-questions.ts";
import { afterShow } from "./room-show.ts";
import { declaredRound, gatheredSheet, shutRound } from "./room-sheet.ts";
import { shutSocket } from "./room-sockets.ts";
import { heldAll, heldOf, hostConn, hostNOf, hostPictureOf, liveSeats, looseOf, openQ, openQs, seatConn } from "./room-view.ts";
import { type Effects, pictureToPhones, pictureToSeat, putRoom, putSeat, seatToHost, toHost, toPhone, wipe, withSocket } from "./room-write.ts";

/**
 * Makes a socket the host once the shell hashed its key: a second host connection replaces the first (`bye replaced`);
 * a wrong key hears `bye expired` and is closed — a saved game whose PIN another room now holds stops reconnecting, and
 * learns nothing but that its room is gone. The host gets the whole picture.
 * @param room - the room
 * @param conn - the socket that sent `host`
 * @param hash - the key's hash
 * @param now - the room's clock
 * @param effects - the step's effects
 */
export function hostReady(room: RoomData, conn: ConnectionId, hash: string, now: number, effects: Effects): RoomData {
  const row = room.stored.room;
  const attachment = room.sockets[conn];
  if (attachment?.role.kind !== "host" || attachment.role.ready) return room;
  if (hash !== row?.keyHash) {
    effects.out.push({ kind: "host", to: conn, message: { t: "bye", why: "expired" } });
    return shutSocket(room, conn, effects, row === null ? "bye" : "key");
  }
  const hostN = hostNOf(room, row);
  const older = hostConn(room);
  let next = room;
  if (older !== null) {
    effects.out.push({ kind: "host", to: older, message: { t: "bye", why: "replaced" } }, { kind: "close", to: older, why: "bye" });
    next = withSocket(next, older, null);
  }
  next = withSocket(next, conn, { ...attachment, role: { kind: "host", ready: true, hostN } });
  toHost(next, effects, { t: "room", picture: hostPictureOf(next, row, now) });
  return next;
}

type Numbered = Exclude<HostUp, { t: "host" }>;
type Applied = Exclude<Numbered, { t: "close" }>;

/**
 * Applies the host's numbered frame when it is the next one (`hostN + 1`) and acknowledges it; any other number gets
 * the whole picture, so the host can send again what the room did not apply.
 * @param room - the room, with its row
 * @param conn - the host's socket
 * @param message - the frame's message
 * @param now - the room's clock
 * @param effects - the step's effects
 */
export function hostFrame(room: RoomData, conn: ConnectionId, message: Numbered, now: number, effects: Effects): RoomData {
  const row = room.stored.room;
  const attachment = room.sockets[conn];
  if (row === null || attachment?.role.kind !== "host") return room;
  if (message.n !== hostNOf(room, row) + 1) {
    toHost(room, effects, { t: "room", picture: hostPictureOf(room, row, now) });
    return room;
  }
  // Because the host gave the game up (points by hand): the room goes at once, as it would at its alarm.
  if (message.t === "close") return wipe(room, effects, "ended");
  const counted = withSocket(room, conn, { ...attachment, role: { ...attachment.role, hostN: message.n } });
  const next = applyHost(counted, { ...row, hostN: message.n }, message, now, effects);
  toHost(next, effects, { t: "ack", n: message.n });
  if (message.t === "show") nameAnswered(row, next, effects);
  return next;
}

/**
 * A question of a declared round shown again already has answers: the host hears which seats' (never what), after the
 * acknowledgement that opened it on its side. A question opened for the first time has none, so nothing is said.
 */
function nameAnswered(before: RoomRow, room: RoomData, effects: Effects): void {
  const row = room.stored.room;
  const q = row === null ? null : openQ(row);
  if (row === null || q === null || row.state !== "open" || declaredRound(row.show) === null || (before.state === "open" && openQ(before) === q)) return;
  for (const seat of liveSeats(room)) if (heldAll(room, row, seat).length > 0) toHost(room, effects, { t: "answered", q, seat: seat.seat });
}

/** One numbered frame; `row` already carries its number, written only when the row changes anyway. */
function applyHost(room: RoomData, row: RoomRow, message: Applied, now: number, effects: Effects): RoomData {
  switch (message.t) {
    case "show":
      return show(room, message.over === true ? withoutSheet(row, message.show) : row, message.show, now, effects);
    case "lock":
      return declaredRound(row.show) === null || openQ(row) === null ? lock(room, row, message.q, now, effects) : lockSheet(room, row, message, now, effects);
    case "result":
      for (const [seat, result] of Object.entries(message.to)) {
        const to = seatConn(room, Number(seat));
        if (to !== null) toPhone(effects, to, { t: "result", result });
      }
      return room;
    case "receipt":
      for (const [seat, receipt] of Object.entries(message.to)) {
        const to = seatConn(room, Number(seat));
        if (to !== null) toPhone(effects, to, { t: "receipt", receipt });
      }
      return room;
    case "seat":
      return seatChange(room, message, now, effects);
    case "end":
      return end(room, row, now, effects);
  }
}

/**
 * A show that opens nothing as the room keeps it: of the question the room is open or locked on, with the questions of
 * that opening (its `q`, `more` and a round's `earlier`, as they were shown when it opened) — only the clock and the paused mark are the new
 * show's. The phones answer the questions of an opening and the lock freezes them, so they stay until the next opening:
 * a host that names fewer of them later (0.66–0.82 did when the time ran out on its device) drops no confirmed answer.
 */
function sameOpening(before: Show, shown: Show): Show {
  if (shown.at !== "question" || before.at !== "question" || before.q.id !== shown.q.id) return shown;
  const kept: { -readonly [K in keyof typeof before]: (typeof before)[K] } = { ...before, clock: shown.clock };
  delete kept.paused;
  return { ...kept, ...(shown.paused === undefined ? {} : { paused: shown.paused }) };
}

/** The row without the sheet the host says is over; a show that asks a question is not where a sheet ends. */
const withoutSheet = (row: RoomRow, shown: Show): RoomRow => (shown.at === "question" || row.frozen?.round === undefined ? row : { ...row, frozen: null });

/**
 * A `show`: opens a question (stamping its deadline from the host's clock), changes the clock of the one it is open or
 * locked on (never its questions: {@link sameOpening}), or goes back to idle. A
 * question that opens in the same declared round belongs to the same opening, so every answer of the round counts on; a
 * new round starts with an empty sheet. A show of anything but the end after `end` puts the room back in play until its lifetime's end (the host went back from
 * the final screen); the alarm `end` brought forward then comes early and is set again (room.ts).
 */
function show(room: RoomData, row: RoomRow, shown: Show, now: number, effects: Effects): RoomData {
  const round = declaredRound(row.show);
  const move = afterShow({ state: row.state, q: openQ(row), round, shut: shutRound(row) }, shown);
  if (row.state === "ended" && move.state === "ended") return room;
  let { ends } = row;
  if (move.state !== "locked") {
    const running = "clock" in shown && shown.clock?.run === true ? shown.clock : null;
    ends = running === null ? null : now + Math.round(running.leftMs);
  }
  const until = row.state === "ended" ? row.lifetimeEnd : row.until;
  const isNewSheet = move.opens && declaredRound(shown) !== null && declaredRound(shown) !== (round ?? row.frozen?.round ?? null);
  const isNewOpening = move.opens && (isNewSheet || declaredRound(shown) === null);
  const next = putRoom(room, { ...row, state: move.state, show: move.opens ? shown : sameOpening(row.show, shown), ends, until, opening: row.opening + (isNewOpening ? 1 : 0), ...(isNewSheet ? { frozen: null } : {}) }, effects);
  pictureToPhones(next, effects, now);
  return next;
}

/**
 * A `lock`: freezes the confirmed answers of the open question and of every other question on show (a Golden pyramid's,
 * in `more`). A lock the room cannot apply still gets an `answers`, so the host moves on instead of waiting: a locked
 * room sends the set it froze (a lock sent again, or one of another question — the room holds no answers to that one);
 * any other room — idle, ended, or open on another question — none for `q`: answers belong to an opening of the
 * question on show, and the host's own `show` of `q` never arrived. That empty set is written as the room's last lock, so
 * the host's picture after a reconnect says the same (SPEC B4).
 */
function lock(room: RoomData, row: RoomRow, q: string, now: number, effects: Effects): RoomData {
  if (row.state === "locked" && row.frozen !== null) {
    toHost(room, effects, { t: "answers", ...forHost(row.frozen) });
    return room;
  }
  if (row.state !== "open" || openQ(row) !== q) {
    const none: Frozen = { q, by: {} };
    toHost(room, effects, { t: "answers", ...none });
    return putRoom(room, { ...row, frozen: none }, effects);
  }
  const [, ...others] = openQs(row);
  const more = others.map((other) => frozenOf(room, row, other));
  const frozen: Frozen = { ...frozenOf(room, row, q), ...(more.length === 0 ? {} : { more }) };
  const next = putRoom(room, { ...row, state: "locked", frozen }, effects);
  toHost(next, effects, { t: "answers", ...frozen });
  pictureToPhones(next, effects, now);
  return next;
}

/**
 * A `lock` while a declared round is on show: gathers the round's whole sheet — every answer confirmed since the last
 * lock, whichever question it is to — and sends all of it, so an `answers` the host lost costs nothing. `last` shuts the
 * sheet for good: nothing is taken after it, and a lock sent again gets the same set.
 */
function lockSheet(room: RoomData, row: RoomRow, message: Extract<HostUp, { t: "lock" }>, now: number, effects: Effects): RoomData {
  const round = declaredRound(row.show);
  if (round === null) return room;
  if (shutRound(row) === round && row.frozen !== null) {
    toHost(room, effects, { t: "answers", ...forHost(row.frozen) });
    return room;
  }
  const seats = liveSeats(room).map((seat) => ({ seat: seat.seat, loose: looseOf(room, seat) }));
  const frozen = gatheredSheet(row, round, seats, message);
  const next = putRoom(room, { ...row, state: "locked", frozen }, effects);
  toHost(next, effects, { t: "answers", ...forHost(frozen) });
  pictureToPhones(next, effects, now);
  return next;
}

/** One question's frozen answers: each seat in play that holds one, never a cleared (`null`) answer. */
function frozenOf(room: RoomData, row: RoomRow, q: string): FrozenQuestion {
  const by: Record<Seat, Given> = {};
  for (const seat of liveSeats(room)) {
    const given = heldOf(room, row, seat, q)?.given ?? null;
    if (given !== null) by[seat.seat] = given;
  }
  return { q, by };
}

/**
 * The host renames or removes a seat; a removed seat's phone is told and closed. A rename past the seat's
 * {@link SEAT_RENAMES_MAX} changes is not written: the host hears the seat as it is, so its lobby shows the name again.
 */
function seatChange(room: RoomData, message: Extract<HostUp, { t: "seat" }>, now: number, effects: Effects): RoomData {
  const seat = room.stored.seats[message.seat];
  if (seat === undefined || seat.gone) return room;
  if (message.remove === true) {
    const next = retireSeat(room, seat, effects);
    const to = seatConn(next, seat.seat);
    if (to === null) return next;
    toPhone(effects, to, { t: "bye", why: "removed" });
    return shutSocket(next, to, effects, "bye");
  }
  if (message.name === undefined) return room;
  const name = seatName(room, message.name, seat.seat);
  if (name === seat.name) return room;
  const state = seatConn(room, seat.seat) === null ? "away" : "in";
  if (seat.renames >= SEAT_RENAMES_MAX) {
    seatToHost(room, seat, effects, state);
    return room;
  }
  const changed = { ...seat, name, renames: seat.renames + 1 };
  const next = putSeat(room, changed, effects);
  seatToHost(next, changed, effects, state);
  pictureToSeat(next, seat.seat, effects, now);
  return next;
}

/** `end`: the room is ended and is gone thirty minutes later, never after its lifetime's end — the alarm moves. */
function end(room: RoomData, row: RoomRow, now: number, effects: Effects): RoomData {
  if (row.state === "ended") return room;
  const until = Math.min(row.lifetimeEnd, now + ROOM_AFTER_END_MS);
  // The end the host showed (with the final standings) stays; any other show becomes a bare end.
  const shown: Show = row.show.at === "end" ? row.show : { at: "end" };
  const next = putRoom(room, { ...row, state: "ended", show: shown, ends: null, until }, effects);
  effects.store.push({ op: "setAlarm", at: until });
  pictureToPhones(next, effects, now);
  return next;
}
