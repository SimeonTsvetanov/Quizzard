// Reading a room (docs/online/ARCHITECTURE.md §4): who is connected, a seat's running number and confirmed answer, and
// the two whole pictures every (re)connection gets (SPEC B4). Used by every part of `roomStep`; reads only.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import type { HostPicture, HostSeat, PhonePicture, Seat } from "./protocol.ts";
import type { Attachment, ConnectionId, HeldAnswer, RoomData, RoomRow, SeatRow } from "./room-data.ts";

/** A socket of a phone seated on a seat. */
type SeatedPhone = Attachment & { readonly role: { readonly kind: "phone"; readonly seat: Seat; readonly n: number; readonly held: HeldAnswer | null } };

const isSeated = (attachment: Attachment, seat: Seat): attachment is SeatedPhone => attachment.role.kind === "phone" && attachment.role.seat === seat;

/**
 * Returns the connection of the host whose key was checked, if one is connected.
 * @param room - the room
 */
export function hostConn(room: RoomData): ConnectionId | null {
  const found = Object.entries(room.sockets).find(([, attachment]) => attachment.role.kind === "host" && attachment.role.ready);
  return found === undefined ? null : found[0];
}

/**
 * Returns the connection of the phone seated on a seat, if one is connected (there is never more than one).
 * @param room - the room
 * @param seat - the seat
 */
export function seatConn(room: RoomData, seat: Seat): ConnectionId | null {
  const found = Object.entries(room.sockets).find(([, attachment]) => isSeated(attachment, seat));
  return found === undefined ? null : found[0];
}

/** The attachment of the phone seated on a seat. */
function seatSocket(room: RoomData, seat: Seat): SeatedPhone | null {
  return Object.values(room.sockets).find((attachment): attachment is SeatedPhone => isSeated(attachment, seat)) ?? null;
}

/**
 * Returns the seats in play, by seat number: every seat that was not removed and did not leave.
 * @param room - the room
 */
export function liveSeats(room: RoomData): readonly SeatRow[] {
  return Object.values(room.stored.seats)
    .filter((row) => !row.gone)
    .sort((a, b) => a.seat - b.seat);
}

/**
 * Returns the host's last applied frame number: its socket's when connected (the row is written less often).
 * @param room - the room
 * @param row - its row
 */
export function hostNOf(room: RoomData, row: RoomRow): number {
  const conn = hostConn(room);
  const role = conn === null ? null : room.sockets[conn]?.role;
  return role?.kind === "host" ? Math.max(row.hostN, role.hostN) : row.hostN;
}

/**
 * Returns a seat's last applied running number: the higher of its row's and its connected socket's.
 * @param room - the room
 * @param seat - its row
 */
export function seatNOf(room: RoomData, seat: SeatRow): number {
  return Math.max(seat.n, seatSocket(room, seat.seat)?.role.n ?? 0);
}

/**
 * Returns the question a room is open or locked on.
 * @param row - the room's row
 */
export function openQ(row: RoomRow): string | null {
  return (row.state === "open" || row.state === "locked") && row.show.at === "question" ? row.show.q.id : null;
}

/**
 * Returns a seat's confirmed answer to the question opened last: the newer of its socket's and its row's (D1).
 * @param room - the room
 * @param row - the room's row
 * @param seat - the seat's row
 */
export function heldOf(room: RoomData, row: RoomRow, seat: SeatRow): HeldAnswer | null {
  const q = openQ(row);
  const counts = (held: HeldAnswer | null): held is HeldAnswer => held !== null && held.opening === row.opening && held.q === q;
  const live = seatSocket(room, seat.seat)?.role.held ?? null;
  const saved = seat.saved;
  if (counts(live) && (!counts(saved) || live.n >= saved.n)) return live;
  return counts(saved) ? saved : null;
}

/**
 * Returns the heroes of the seats in play, each once.
 * @param room - the room
 * @param except - a seat whose own hero does not count (an `edit`)
 */
export function takenHeroes(room: RoomData, except: Seat | null = null): readonly string[] {
  return [...new Set(liveSeats(room).filter((seat) => seat.seat !== except).map((seat) => seat.hero))];
}

/**
 * Returns the room's whole picture for the host: seats in play with who is connected, who answered the open question
 * (never what), and the last frozen answers.
 * @param room - the room
 * @param row - its row
 * @param now - the room's clock
 */
export function hostPictureOf(room: RoomData, row: RoomRow, now: number): HostPicture {
  const seats = liveSeats(room);
  const hostSeats: HostSeat[] = seats.map((seat) => ({ seat: seat.seat, name: seat.name, hero: seat.hero, state: seatConn(room, seat.seat) === null ? "away" : "in" }));
  const picture: HostPicture = { v: row.v, state: row.state, hostN: hostNOf(room, row), now, seats: hostSeats, ...(row.frozen === null ? {} : { frozen: row.frozen }) };
  const q = openQ(row);
  if (row.state !== "open" || q === null) return picture;
  const answered = seats.filter((seat) => heldOf(room, row, seat) !== null).map((seat) => seat.seat);
  return { ...picture, open: { q, ends: row.ends, answered } };
}

/** A seat's own answer as its phone sees it: held while open, frozen once locked. */
function ownOf(room: RoomData, row: RoomRow, seat: SeatRow, now: number): PhonePicture["own"] {
  const q = openQ(row);
  if (q === null) return undefined;
  if (row.state === "locked") {
    const given: Given | null = row.frozen?.q === q ? (row.frozen.by[seat.seat] ?? null) : null;
    return { q, given, final: true };
  }
  const held = heldOf(room, row, seat);
  return held === null ? undefined : { q, given: held.given, final: row.ends !== null && now > row.ends };
}

/**
 * Returns the room's whole picture for one seat's phone: never another seat's answer, never a right answer.
 * @param room - the room
 * @param row - its row
 * @param seat - the phone's seat
 * @param now - the room's clock
 */
export function phonePictureOf(room: RoomData, row: RoomRow, seat: SeatRow, now: number): PhonePicture {
  const own = ownOf(room, row, seat, now);
  const picture: PhonePicture = { v: row.v, state: row.state, now, lang: row.lang, name: seat.name, hero: seat.hero, n: seatNOf(room, seat), show: row.show, ends: row.ends };
  return own === undefined ? picture : { ...picture, own };
}
