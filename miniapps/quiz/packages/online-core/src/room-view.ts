// Reading a room (docs/online/ARCHITECTURE.md §4): who is connected, a seat's running number and confirmed answer, and
// the two whole pictures every (re)connection gets (SPEC B4). Used by every part of `roomStep`; reads only.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import type { HostPicture, HostSeat, OwnAnswer, PhonePicture, Seat } from "./protocol.ts";
import type { Attachment, ConnectionId, HeldAnswer, RoomData, RoomRow, SeatRow } from "./room-data.ts";
import { fitPicture, forHost, withQuestions } from "./room-questions.ts";
import { declaredRound, gatheredN, sheetAnswer, sheetOwn, sheetPicture, takenQuestions } from "./room-sheet.ts";

/** A socket of a phone seated on a seat. */
type SeatedPhone = Attachment & { readonly role: { readonly kind: "phone"; readonly seat: Seat; readonly n: number; readonly held: readonly HeldAnswer[] } };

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
 * Returns a seat's last applied running number: the highest of its row's, its connected socket's and the round's sheet.
 * @param room - the room
 * @param seat - its row
 */
export function seatNOf(room: RoomData, seat: SeatRow): number {
  const row = room.stored.room;
  return Math.max(seat.n, seatSocket(room, seat.seat)?.role.n ?? 0, row === null ? 0 : gatheredN(row, seat.seat));
}

/**
 * Returns a seat's confirmed answers outside the room's row: its socket's, then those written when a socket closed.
 * @param room - the room
 * @param seat - the seat's row
 */
export function looseOf(room: RoomData, seat: SeatRow): readonly HeldAnswer[] {
  return [...(seatSocket(room, seat.seat)?.role.held ?? []), ...seat.saved];
}

/**
 * Returns the question a room is open or locked on.
 * @param row - the room's row
 */
export function openQ(row: RoomRow): string | null {
  return (row.state === "open" || row.state === "locked") && row.show.at === "question" ? row.show.q.id : null;
}

/**
 * Returns the questions a room is open or locked on: the show's own, then its `more` ones (a Golden pyramid's).
 * @param row - the room's row
 */
export function openQs(row: RoomRow): readonly string[] {
  const q = openQ(row);
  if (q === null || row.show.at !== "question") return [];
  return [q, ...(row.show.more ?? []).map((question) => question.id)];
}

/**
 * Returns a seat's confirmed answer to a question opened last: the newer of its socket's and its row's (D1); of a
 * declared round, its answer on the round's sheet (room-sheet.ts).
 * @param room - the room
 * @param row - the room's row
 * @param seat - the seat's row
 * @param q - the question; left out = the show's own
 */
export function heldOf(room: RoomData, row: RoomRow, seat: SeatRow, q: string | null = openQ(row)): HeldAnswer | null {
  const isOn = q !== null && openQs(row).includes(q);
  if (isOn && declaredRound(row.show) !== null) return sheetAnswer(row, seat.seat, looseOf(room, seat), q);
  const find = (list: readonly HeldAnswer[]): HeldAnswer | null => (isOn ? (list.find((held) => held.opening === row.opening && held.q === q) ?? null) : null);
  const live = find(seatSocket(room, seat.seat)?.role.held ?? []);
  const saved = find(seat.saved);
  if (live !== null && (saved === null || live.n >= saved.n)) return live;
  return saved;
}

/**
 * Returns a seat's confirmed answers to the questions on show, one per question it answered, in the show's order.
 * @param room - the room
 * @param row - the room's row
 * @param seat - the seat's row
 */
export function heldAll(room: RoomData, row: RoomRow, seat: SeatRow): readonly HeldAnswer[] {
  return openQs(row).flatMap((q) => heldOf(room, row, seat, q) ?? []);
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
 * Returns the room's whole picture for the host: seats in play with who is connected, who answered a question on show
 * (never what), and the last frozen answers.
 * @param room - the room
 * @param row - its row
 * @param now - the room's clock
 */
export function hostPictureOf(room: RoomData, row: RoomRow, now: number): HostPicture {
  const seats = liveSeats(room);
  const hostSeats: HostSeat[] = seats.map((seat) => ({ seat: seat.seat, name: seat.name, hero: seat.hero, state: seatConn(room, seat.seat) === null ? "away" : "in" }));
  const picture: HostPicture = { v: row.v, state: row.state, hostN: hostNOf(room, row), now, seats: hostSeats, ...(row.frozen === null ? {} : { frozen: forHost(row.frozen) }), sheet: true };
  const q = openQ(row);
  if (row.state !== "open" || q === null) return picture;
  const answered = seats.filter((seat) => heldAll(room, row, seat).length > 0).map((seat) => seat.seat);
  const round = declaredRound(row.show);
  return { ...picture, open: { q, ends: row.ends, answered, ...(round === null ? {} : { round }) } };
}

/** A seat's own answer to one question on show as its phone sees it: held while open, frozen once locked (or none). */
function ownOf(room: RoomData, row: RoomRow, seat: SeatRow, q: string, now: number): OwnAnswer | undefined {
  if (declaredRound(row.show) !== null) return sheetOwn(row, seat.seat, looseOf(room, seat), q, now);
  if (row.state === "locked") {
    const frozen = row.frozen === null ? undefined : [row.frozen, ...(row.frozen.more ?? [])].find((each) => each.q === q);
    const given: Given | null = frozen?.by[seat.seat] ?? null;
    return { q, given, final: true };
  }
  const held = heldOf(room, row, seat, q);
  return held === null ? undefined : { q, given: held.given, final: row.ends !== null && now > row.ends };
}

/**
 * Returns the room's whole picture for one seat's phone: never another seat's answer, never a right answer.
 * @param room - the room
 * @param row - its row
 * @param seat - the phone's seat
 * @param now - the room's clock
 * @param to - `isBack`: the phone just came back, so a round that is over is listed whole (its page may be a new one)
 */
export function phonePictureOf(room: RoomData, row: RoomRow, seat: SeatRow, now: number, { isBack = false }: { readonly isBack?: boolean } = {}): PhonePicture {
  const [first, ...more] = openQs(row);
  const own = first === undefined ? undefined : ownOf(room, row, seat, first, now);
  const ownMore = more.flatMap((q) => ownOf(room, row, seat, q, now) ?? []);
  const picture: PhonePicture = { v: row.v, state: row.state, now, lang: row.lang, name: seat.name, hero: seat.hero, n: seatNOf(room, seat), show: row.show, ends: row.ends };
  const seen = sheetPicture(row, seat.seat, looseOf(room, seat), now);
  const sheet = seen !== null && isBack ? withQuestions(seen, row.frozen, takenQuestions(row.show)) : seen;
  return fitPicture({ ...picture, ...(own === undefined ? {} : { own }), ...(ownMore.length === 0 ? {} : { ownMore }), ...(sheet === null ? {} : { sheet }) });
}
