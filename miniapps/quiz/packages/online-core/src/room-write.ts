// Changing a room inside one step (docs/online/ARCHITECTURE.md §5 "Room"): new rows and attachments as new objects,
// and the sends, closes and row writes the step collects for its shell. Only `roomStep`'s parts use it.
import type { HostDown, PhoneDown, Seat } from "./protocol.ts";
import { wipeRows } from "./room-budget.ts";
import { type Attachment, type CloseWhy, type ConnectionId, EMPTY_ROOM, type Out, type RoomData, type RoomRow, type SeatRow, type StoreOp, type WipeWhy } from "./room-data.ts";
import { hostConn, phonePictureOf, seatConn } from "./room-view.ts";

/** What one step collects; filled in order and handed back as it is. */
export interface Effects {
  readonly out: Out[];
  readonly store: StoreOp[];
}

/**
 * Returns the room with a new row, and writes it.
 * @param room - the room
 * @param row - its new row
 * @param effects - the step's effects
 */
export function putRoom(room: RoomData, row: RoomRow, effects: Effects): RoomData {
  effects.store.push({ op: "putRoom", row });
  return { ...room, stored: { ...room.stored, room: row } };
}

/**
 * Returns the room with a seat's new row, and writes it.
 * @param room - the room
 * @param seat - the seat's new row
 * @param effects - the step's effects
 */
export function putSeat(room: RoomData, seat: SeatRow, effects: Effects): RoomData {
  effects.store.push({ op: "putSeat", row: seat });
  return { ...room, stored: { ...room.stored, seats: { ...room.stored.seats, [seat.seat]: seat } } };
}

/**
 * Returns the room with a socket's new attachment, or without the socket (`null`). Attachments are not rows.
 * @param room - the room
 * @param conn - the socket
 * @param attachment - its new attachment
 */
export function withSocket(room: RoomData, conn: ConnectionId, attachment: Attachment | null): RoomData {
  if (attachment !== null) return { ...room, sockets: { ...room.sockets, [conn]: attachment } };
  const sockets = Object.fromEntries(Object.entries(room.sockets).filter(([key]) => key !== conn));
  return { ...room, sockets };
}

/**
 * Sends a message to a phone's socket.
 * @param effects - the step's effects
 * @param to - the socket
 * @param message - the message
 */
export function toPhone(effects: Effects, to: ConnectionId, message: PhoneDown): void {
  effects.out.push({ kind: "phone", to, message });
}

/**
 * Sends a message to the host, when it is connected.
 * @param room - the room
 * @param effects - the step's effects
 * @param message - the message
 */
export function toHost(room: RoomData, effects: Effects, message: HostDown): void {
  const to = hostConn(room);
  if (to !== null) effects.out.push({ kind: "host", to, message });
}

/**
 * Closes a socket (a `bye`, when one is said, is sent before).
 * @param effects - the step's effects
 * @param to - the socket
 * @param why - why, for the shell's log
 */
export function closeSocket(effects: Effects, to: ConnectionId, why: CloseWhy): void {
  effects.out.push({ kind: "close", to, why });
}

/**
 * Tells the host how a seat is: in, away or gone.
 * @param room - the room
 * @param seat - the seat's row
 * @param effects - the step's effects
 * @param state - its state
 */
export function seatToHost(room: RoomData, seat: SeatRow, effects: Effects, state: "in" | "away" | "gone"): void {
  toHost(room, effects, { t: "seat", seat: seat.seat, name: seat.name, hero: seat.hero, state });
}

/**
 * Sends one seat's phone its whole picture, when it is connected.
 * @param room - the room
 * @param seat - the seat
 * @param effects - the step's effects
 * @param now - the room's clock
 * @param why - `isBack`: the phone just came back ({@link phonePictureOf})
 */
export function pictureToSeat(room: RoomData, seat: Seat, effects: Effects, now: number, why: { readonly isBack?: boolean } = {}): void {
  const row = room.stored.room;
  const seatRow = room.stored.seats[seat];
  const to = seatConn(room, seat);
  if (row === null || seatRow === undefined || to === null) return;
  toPhone(effects, to, { t: "picture", picture: phonePictureOf(room, row, seatRow, now, why) });
}

/**
 * Sends every connected phone its whole picture.
 * @param room - the room
 * @param effects - the step's effects
 * @param now - the room's clock
 */
export function pictureToPhones(room: RoomData, effects: Effects, now: number): void {
  for (const seat of Object.values(room.stored.seats)) if (!seat.gone) pictureToSeat(room, seat.seat, effects, now);
}

/**
 * Wipes the room (SPEC O7): every socket hears why and is closed, every row is deleted with the alarm.
 * @param room - the room
 * @param effects - the step's effects
 * @param why - `expired` (its time is up), `ended` (the host closed it; the host itself hears nothing more) or `spent`
 * (its rows are used up: phones hear `bye ended`, the host `bye expired` — the protocol's word for a room that is gone)
 * @returns the empty room
 */
export function wipe(room: RoomData, effects: Effects, why: WipeWhy): RoomData {
  for (const [to, attachment] of Object.entries(room.sockets)) {
    if (attachment.role.kind !== "host") toPhone(effects, to, { t: "bye", why: why === "expired" ? "expired" : "ended" });
    else if (why !== "ended") effects.out.push({ kind: "host", to, message: { t: "bye", why: "expired" } });
    closeSocket(effects, to, "bye");
  }
  const rows = wipeRows(room.stored);
  if (rows > 0) effects.store.push({ op: "deleteAll", rows, why });
  return EMPTY_ROOM;
}
