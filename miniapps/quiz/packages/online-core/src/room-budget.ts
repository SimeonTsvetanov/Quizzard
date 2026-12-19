// A room's own count of the rows it writes, and the most it may write (docs/online/ARCHITECTURE.md §4 "Rows written";
// STACK contradiction 1: 100,000 rows a day for the whole account). The count lives in the rows the room writes anyway —
// the room row for itself and the alarm, each seat row for itself — so it survives hibernation and costs no row of its
// own. `roomStep` counts every step with it and ends a room whose next step would pass the budget.
import { MAX_SEATS } from "./limits.ts";
import type { Seat } from "./protocol.ts";
import { type RoomData, type RoomStepped, rowsOf, type StoreOp } from "./room-data.ts";

/**
 * The most SQLite rows one room may write in its life, its own deletion included; a step that would pass it ends the
 * room instead (`bye ended`, everything deleted).
 * @remarks
 * `ROOMS_PER_DAY` (wrangler.jsonc, 90) × (this + 7 rows outside the room's count: its two tables and the gate's counters)
 * = 90,630, under 100,000 (services/rooms/scripts/check-config.ts refuses more). Measured with `pnpm rooms:measure`
 * (13 teams × 40 questions since 0.77.0, with the stage's screens the phones mirror since PLAN ON-08d — each answer, and a
 * round's opening, "Pens down", points and leaderboard every 10 questions): 224 rows with no phone dropping, 264 with one
 * a question, 744 with every phone dropping inside every question — about 5 rows a question plus 1 for each phone that
 * drops after it answered (222, 262 and 702 with 12 teams; 162, 202 and 642 before ON-08d). So 1,000 holds a 54-question
 * game in that worst case (about 996) and about 180 questions with no drops; 750 (× 120 rooms) would end a 40-question game whose phones all drop every
 * question.
 */
export const ROOM_ROWS_MAX = 1_000;
/**
 * The most times one seat's name or hero may change (a phone's `edit`, the host's rename); later changes are ignored. A
 * team fixes a typo or two; without a cap one socket alternating two names writes a row a frame.
 */
export const SEAT_RENAMES_MAX = 10;
/**
 * The most joins one room takes in its life, a seat left in the lobby and taken again included; later joins hear
 * `bye busy`. Four times the seats (52): a full room, teams that leave and join again, late teams. It bounds a join-and-leave
 * loop to 2 rows a join.
 */
export const ROOM_JOINS_MAX = 4 * MAX_SEATS;

type Stored = RoomData["stored"];

/**
 * Returns the rows a room has written since it was created: its row's count and every seat's.
 * @param stored - the room's rows
 */
export function rowsSpent(stored: Stored): number {
  if (stored.room === null) return 0;
  return Object.values(stored.seats).reduce((sum, seat) => sum + seat.written, stored.room.written);
}

/**
 * Returns the rows deleting the room costs: its row and every seat row.
 * @param stored - the room's rows
 */
export function wipeRows(stored: Stored): number {
  return (stored.room === null ? 0 : 1) + Object.keys(stored.seats).length;
}

/**
 * Returns how many joins the room has taken.
 * @param stored - the room's rows
 */
export function joinsSpent(stored: Stored): number {
  return Object.values(stored.seats).reduce((sum, seat) => sum + seat.joins, 0);
}

/** The counts after a step's writes: the room row's (row and alarm) and each seat's that was written. */
interface Tally {
  readonly room: number;
  readonly alarms: number;
  readonly seats: ReadonlyMap<Seat, number>;
}

/** Counts the writes after the step's last wipe on top of what the rows held before (nothing, after a wipe). */
function tally(prior: Stored, writes: readonly StoreOp[], wiped: boolean): Tally {
  let room = wiped || prior.room === null ? 0 : prior.room.written;
  let alarms = 0;
  const seats = new Map<Seat, number>();
  for (const op of writes) {
    if (op.op === "putRoom") room += rowsOf(op);
    if (op.op === "setAlarm") alarms += rowsOf(op);
    if (op.op !== "putSeat") continue;
    const before = wiped ? 0 : (prior.seats[op.row.seat]?.written ?? 0);
    seats.set(op.row.seat, (seats.get(op.row.seat) ?? before) + rowsOf(op));
  }
  return { room: room + alarms, alarms, seats };
}

/**
 * Writes a step's row counts into the rows it writes: the room row carries its own writes and the alarm's, each seat row
 * its own. An alarm set without the room row (an alarm that came early) also writes the row, so the count is kept.
 * @param prior - the room before the step (after its expiry, when it had one)
 * @param stepped - the step as the room's parts made it
 * @returns the same step with counted rows, in its writes and in the room it returns
 */
export function countRows(prior: RoomData, stepped: RoomStepped): RoomStepped {
  const wipeAt = stepped.store.findLastIndex((op) => op.op === "deleteAll");
  const head = stepped.store.slice(0, wipeAt + 1);
  const writes = stepped.store.slice(wipeAt + 1);
  const room = stepped.room.stored.room;
  if (room === null || writes.length === 0) return stepped;
  const counts = tally(prior.stored, writes, wipeAt >= 0);
  const roomWritten = writes.some((op) => op.op === "putRoom");
  const written = roomWritten || counts.alarms === 0 ? counts.room : counts.room + 1;
  const counted = writes.map((op): StoreOp => {
    if (op.op === "putRoom") return { op: "putRoom", row: { ...op.row, written } };
    if (op.op === "putSeat") return { op: "putSeat", row: { ...op.row, written: counts.seats.get(op.row.seat) ?? op.row.written } };
    return op;
  });
  const extra: StoreOp[] = roomWritten || counts.alarms === 0 ? [] : [{ op: "putRoom", row: { ...room, written } }];
  const seats = { ...stepped.room.stored.seats };
  for (const [seat, count] of counts.seats) {
    const row = seats[seat];
    if (row !== undefined) seats[seat] = { ...row, written: count };
  }
  const stored = { room: { ...room, written }, seats };
  return { ...stepped, room: { ...stepped.room, stored }, store: [...head, ...counted, ...extra] };
}

/**
 * Tells whether a room would have written more than {@link ROOM_ROWS_MAX} once it is deleted.
 * @param stored - the room's rows after a step, counted by {@link countRows}
 */
export function isOverBudget(stored: Stored): boolean {
  return stored.room !== null && rowsSpent(stored) + wipeRows(stored) > ROOM_ROWS_MAX;
}
