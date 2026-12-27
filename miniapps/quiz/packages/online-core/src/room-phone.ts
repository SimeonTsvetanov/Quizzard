// What a room does with a phone's frames (docs/online/ARCHITECTURE.md §4, §6 steps 2 and 5): look, join and back (a
// token drawn or hashed by the shell first, then room-seats.ts), edit in the lobby, answer, leave. Parts of `roomStep`;
// a phone's frame is already read and allowed for its role.
import { answerFault } from "./given.ts";
import { fitsAttachment } from "./limits.ts";
import type { PhoneQuestion, PhoneUp, Seat } from "./protocol.ts";
import type { ConnectionId, HeldAnswer, RoomData, RoomRow, SeatRow } from "./room-data.ts";
import { SEAT_RENAMES_MAX } from "./room-budget.ts";
import { byePhone, freeSeat, isHeroRefused, lobbyOf, retireSeat, seatName } from "./room-seats.ts";
import { shutSocket } from "./room-sockets.ts";
import { isSheetOpen, takenQuestions, ungathered } from "./room-sheet.ts";
import { heldAll, looseOf, openQ, openQs } from "./room-view.ts";
import { type Effects, pictureToSeat, putSeat, seatToHost, toHost, toPhone, withSocket } from "./room-write.ts";

/** When a confirmed answer is written to its seat's row (ARCHITECTURE D1): when its socket closes, or at every save. */
export type AnswerRows = "atClose" | "perSave";
/**
 * When a confirmed answer is written to its seat's row (ARCHITECTURE D1). `"atClose"`: it stays in its socket's
 * attachment and is written only when the socket closes before the lock — about 190 rows a game; `"perSave"`: a row
 * for every confirmed answer, about 720, and nothing rests on how Cloudflare closes sockets. ON-03b's eviction test
 * decides; this is the one switch.
 */
export const ANSWER_ROW_PER_SAVE: AnswerRows = "atClose";

/**
 * Applies a phone's frame (already allowed for its role): `join` and `back` ask the shell for a token or a hash first;
 * the rest act at once.
 * @param room - the room
 * @param conn - the phone's socket
 * @param message - the frame's message
 * @param now - the room's clock
 * @param effects - the step's effects
 */
export function phoneFrame(room: RoomData, conn: ConnectionId, message: PhoneUp, now: number, effects: Effects): RoomData {
  const row = room.stored.room;
  const role = room.sockets[conn]?.role;
  if (row === null) return byePhone(room, conn, effects, "none");
  if (role?.kind !== "phone") return room;
  switch (message.t) {
    case "look":
      toPhone(effects, conn, lobbyOf(room, row));
      return room;
    case "join":
      effects.out.push({ kind: "mint", to: conn, for: { name: message.name, hero: message.hero } });
      return room;
    case "back":
      // The phone's `n` is not needed: the picture's `n` tells the phone what to send again.
      effects.out.push({ kind: "hash", to: conn, secret: message.token, for: { t: "back", seat: message.seat } });
      return room;
    case "answer":
    case "edit":
    case "leave":
      return role.seat === null ? room : seatedFrame(room, conn, role.seat, message, now, effects);
  }
}

/** The frames of a seated phone. */
function seatedFrame(room: RoomData, conn: ConnectionId, seat: Seat, message: Extract<PhoneUp, { t: "answer" | "edit" | "leave" }>, now: number, effects: Effects): RoomData {
  const seatRow = room.stored.seats[seat];
  if (seatRow === undefined || seatRow.gone) return room;
  switch (message.t) {
    case "answer":
      return answer(room, conn, seatRow, message, now, effects);
    case "edit":
      return edit(room, seatRow, message, now, effects);
    case "leave": {
      const out = room.stored.room?.state === "lobby" ? freeSeat(room, seatRow, effects) : retireSeat(room, seatRow, effects);
      return shutSocket(out, conn, effects, "left");
    }
  }
}

/**
 * The question the room takes an answer to now: the show's own, one of its `more` (a Golden pyramid's) or, in a declared
 * round, one of its `earlier`; `null` once it is too late. Of a declared round that is when its sheet is shut, else when
 * the room is not open; and past the deadline, unless the clock is only shown (`soft`).
 */
function questionTaken(row: RoomRow, q: string, now: number): PhoneQuestion | null {
  const { show } = row;
  if (show.at !== "question") return null;
  const isTaking = show.round === undefined ? row.state === "open" : isSheetOpen(row);
  const isPast = show.soft !== true && row.ends !== null && now > row.ends;
  return isTaking && !isPast ? (takenQuestions(show).find((question) => question.id === q) ?? null) : null;
}

/** The seat's other answers its socket goes on carrying: this opening's, less those a lock of the round has gathered. */
function carried(row: RoomRow, seat: SeatRow, held: readonly HeldAnswer[], q: string): readonly HeldAnswer[] {
  const others = held.filter((other) => other.opening === row.opening && other.q !== q);
  return isSheetOpen(row) ? ungathered(row, seat.seat, others) : others;
}

/**
 * An answer to a question the room takes ({@link questionTaken}): applied only above the seat's running number and when
 * it fits its question. The seat keeps one per question; the host hears "answered" at its first on the screen.
 */
function answer(room: RoomData, conn: ConnectionId, seat: SeatRow, message: Extract<PhoneUp, { t: "answer" }>, now: number, effects: Effects): RoomData {
  const row = room.stored.room;
  const attachment = room.sockets[conn];
  const role = attachment?.role;
  if (row === null || attachment === undefined || role?.kind !== "phone" || message.n <= Math.max(seat.n, role.n)) return room;
  const { q, n, given } = message;
  const question = questionTaken(row, q, now);
  if (question === null) {
    toPhone(effects, conn, { t: "refused", q, n, why: "late" });
    return room;
  }
  const fault = given === null ? null : answerFault(question, given);
  if (fault !== null) {
    toPhone(effects, conn, { t: "refused", q, n, why: fault });
    return room;
  }
  const first = openQs(row).includes(q) && heldAll(room, row, seat).length === 0;
  const held: HeldAnswer = { opening: row.opening, q, n, given };
  const attached = { ...attachment, role: { ...role, n, held: [...carried(row, seat, role.held, q), held] } };
  // The shell serializes `{ conn, attachment }`; an attachment the runtime cannot take would throw and lose the answer.
  if (!fitsAttachment({ conn, attachment: attached })) {
    toPhone(effects, conn, { t: "refused", q, n, why: "size" });
    return room;
  }
  let next = withSocket(room, conn, attached);
  if (ANSWER_ROW_PER_SAVE === "perSave") next = putSeat(next, { ...seat, n, saved: isSheetOpen(row) ? ungathered(row, seat.seat, looseOf(next, seat)) : heldAll(next, row, seat) }, effects);
  toPhone(effects, conn, { t: "saved", q, n });
  if (first) toHost(next, effects, { t: "answered", q: openQ(row) ?? q, seat: seat.seat });
  return next;
}

/**
 * A new name or hero, in the lobby only and up to {@link SEAT_RENAMES_MAX} changes; one that changes nothing writes
 * nothing. The phone gets its picture either way.
 */
function edit(room: RoomData, seat: SeatRow, message: Extract<PhoneUp, { t: "edit" }>, now: number, effects: Effects): RoomData {
  if (room.stored.room?.state !== "lobby" || seat.renames >= SEAT_RENAMES_MAX) {
    pictureToSeat(room, seat.seat, effects, now);
    return room;
  }
  const hero = isHeroRefused(room, message.hero, seat.seat) ? seat.hero : message.hero;
  const name = seatName(room, message.name, seat.seat);
  let next = room;
  if (hero !== seat.hero || name !== seat.name) {
    const changed = { ...seat, name, hero, renames: seat.renames + 1 };
    next = putSeat(room, changed, effects);
    seatToHost(next, changed, effects, "in");
  }
  pictureToSeat(next, seat.seat, effects, now);
  return next;
}
