// A room's seats (docs/online/ARCHITECTURE.md §4 "PIN / Host key, seat token"; SPEC O2, B7): a phone seated once the
// shell drew its token, seated again at `back` once the shell hashed it, a seat taken out of play, and the rules for a
// seat's name and hero. Parts of `roomStep`, used by the phone's and the host's frames.
import { HERO_COUNT, MAX_SEATS } from "./limits.ts";
import { cleanName, uniqueName } from "./names.ts";
import type { PhoneDown, Seat } from "./protocol.ts";
import type { ConnectionId, MintFor, RoomData, RoomRow, SeatRow } from "./room-data.ts";
import { shutSocket } from "./room-sockets.ts";
import { liveSeats, phonePictureOf, seatConn, takenHeroes } from "./room-view.ts";
import { type Effects, pictureToSeat, putSeat, seatToHost, toPhone, withSocket } from "./room-write.ts";

/** Why a phone is told to go. */
export type PhoneSay = Extract<PhoneDown, { t: "bye" }>["why"];

/**
 * Says goodbye to a phone and closes its socket.
 * @param room - the room
 * @param conn - the phone's socket
 * @param effects - the step's effects
 * @param why - the reason the phone shows
 */
export function byePhone(room: RoomData, conn: ConnectionId, effects: Effects, why: PhoneSay): RoomData {
  toPhone(effects, conn, { t: "bye", why });
  return shutSocket(room, conn, effects, "bye");
}

/**
 * Tells whether a hero is taken while free ones are left (with more teams than heroes, one may be picked twice).
 * @param room - the room
 * @param hero - the hero asked for
 * @param except - a seat whose own hero does not count (an `edit`)
 */
export function isHeroRefused(room: RoomData, hero: string, except: Seat | null): boolean {
  const taken = takenHeroes(room, except);
  return taken.length < HERO_COUNT && taken.includes(hero);
}

/**
 * Returns a typed name as a seat keeps it: cleaned, and numbered when another seat in play has it; "" for a name of
 * nothing but spaces (the host shows its default name).
 * @param room - the room
 * @param typed - the name as the phone or the host sent it
 * @param except - the seat being renamed, whose own name does not count
 */
export function seatName(room: RoomData, typed: string, except: Seat | null): string {
  const name = cleanName(typed);
  if (name === null) return "";
  return uniqueName(name, liveSeats(room).filter((seat) => seat.seat !== except).map((seat) => seat.name));
}

/**
 * Returns what a phone hears before it joins: the room's language, the heroes taken and the room's state.
 * @param room - the room
 * @param row - its row
 */
export function lobbyOf(room: RoomData, row: RoomRow): PhoneDown {
  return { t: "lobby", lang: row.lang, taken: takenHeroes(room), state: row.state };
}

/**
 * Returns the room with a seat out of play (removed by the host, or left): its row emptied and its token dead, the
 * host told; its number is never given again. A confirmed answer of it no longer counts.
 * @param room - the room
 * @param seat - the seat's row
 * @param effects - the step's effects
 */
export function retireSeat(room: RoomData, seat: SeatRow, effects: Effects): RoomData {
  seatToHost(room, seat, effects, "gone");
  return putSeat(room, { seat: seat.seat, name: "", hero: "", tokenHash: "", gone: true, n: seat.n, saved: [] }, effects);
}

/**
 * Seats a phone whose token the shell drew: a new seat, unless the room has ended, is full, or the hero is taken
 * while free ones are left (the phone then hears the lobby again and picks another).
 * @param room - the room
 * @param conn - the phone's socket
 * @param minted - the token, its hash and the join's name and hero
 * @param now - the room's clock
 * @param effects - the step's effects
 */
export function joinSeat(room: RoomData, conn: ConnectionId, minted: { readonly token: string; readonly tokenHash: string; readonly for: MintFor }, now: number, effects: Effects): RoomData {
  const row = room.stored.room;
  const attachment = room.sockets[conn];
  if (attachment?.role.kind !== "phone" || attachment.role.seat !== null) return room;
  if (row === null) return byePhone(room, conn, effects, "none");
  if (row.state === "ended") return byePhone(room, conn, effects, "ended");
  if (liveSeats(room).length >= MAX_SEATS) return byePhone(room, conn, effects, "busy");
  if (isHeroRefused(room, minted.for.hero, null)) {
    toPhone(effects, conn, lobbyOf(room, row));
    return room;
  }
  const seat = Math.max(0, ...Object.values(room.stored.seats).map((taken) => taken.seat)) + 1;
  const seatRow: SeatRow = { seat, name: seatName(room, minted.for.name, null), hero: minted.for.hero, tokenHash: minted.tokenHash, gone: false, n: 0, saved: [] };
  let next = putSeat(room, seatRow, effects);
  next = withSocket(next, conn, { ...attachment, role: { kind: "phone", seat, n: 0, held: [] } });
  toPhone(effects, conn, { t: "joined", seat, token: minted.token, picture: phonePictureOf(next, row, seatRow, now) });
  seatToHost(next, seatRow, effects, "in");
  return next;
}

/**
 * Seats a phone that came `back` once the shell hashed its token: a live token takes the seat over from an older
 * socket (`bye replaced`) with its running number and confirmed answers; a removed seat's token is dead. The host hears
 * the seat is in either way: a phone that came back has lost what was relayed to it, and the host tells it its result
 * again (the room keeps none, SPEC O4).
 * @param room - the room
 * @param conn - the phone's socket
 * @param back - the seat asked for and the token's hash
 * @param now - the room's clock
 * @param effects - the step's effects
 */
export function backSeat(room: RoomData, conn: ConnectionId, back: { readonly seat: Seat; readonly hash: string }, now: number, effects: Effects): RoomData {
  const attachment = room.sockets[conn];
  if (attachment?.role.kind !== "phone" || attachment.role.seat !== null) return room;
  const seat = room.stored.seats[back.seat];
  if (room.stored.room === null || seat === undefined) return byePhone(room, conn, effects, "none");
  if (seat.gone) return byePhone(room, conn, effects, "removed");
  if (seat.tokenHash !== back.hash) return byePhone(room, conn, effects, "none");
  const older = seatConn(room, seat.seat);
  const olderRole = older === null ? undefined : room.sockets[older]?.role;
  let next = room;
  if (older !== null) {
    toPhone(effects, older, { t: "bye", why: "replaced" });
    effects.out.push({ kind: "close", to: older, why: "bye" });
    next = withSocket(next, older, null);
  }
  const carried = olderRole?.kind === "phone" ? olderRole : null;
  next = withSocket(next, conn, { ...attachment, role: { kind: "phone", seat: seat.seat, n: Math.max(seat.n, carried?.n ?? 0), held: carried?.held ?? [] } });
  pictureToSeat(next, seat.seat, effects, now);
  seatToHost(next, seat, effects, "in");
  return next;
}
