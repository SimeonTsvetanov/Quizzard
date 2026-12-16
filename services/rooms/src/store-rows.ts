// The rows of a room's SQLite as SQL sees them (docs/online/ARCHITECTURE.md §4 "In SQLite"): the two tables, the columns
// added since, the upserts, and the conversion of a row to online-core's `RoomRow` / `SeatRow` and back. Used by store.ts.
import { type HeldAnswer, type Frozen, type Lang, ROOM_LIFETIME_MS, type RoomRow, type RoomState, type SeatRow, type Show } from "@simeonts/quizzard-quiz-online-core";

/**
 * Columns added after the tables were first written (a schema change adds, never renames or drops: README "Releasing").
 * A table made before them gets them on the room's first wake; a row written before them reads their default.
 */
export const ADDED_COLUMNS = {
  room: ["lifetime_end INTEGER NOT NULL DEFAULT 0", "written INTEGER NOT NULL DEFAULT 0"],
  seats: ["written INTEGER NOT NULL DEFAULT 0", "renames INTEGER NOT NULL DEFAULT 0", "joins INTEGER NOT NULL DEFAULT 1", "free INTEGER NOT NULL DEFAULT 0"],
} as const;
export const ROOM_TABLE = `CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), v INTEGER NOT NULL, key_hash TEXT NOT NULL, created INTEGER NOT NULL, until INTEGER NOT NULL, lang TEXT NOT NULL, state TEXT NOT NULL, host_n INTEGER NOT NULL, show TEXT NOT NULL, ends INTEGER, opening INTEGER NOT NULL, frozen TEXT, ${ADDED_COLUMNS.room.join(", ")})`;
export const SEATS_TABLE = `CREATE TABLE IF NOT EXISTS seats (seat INTEGER PRIMARY KEY, name TEXT NOT NULL, hero TEXT NOT NULL, token_hash TEXT NOT NULL, gone INTEGER NOT NULL, n INTEGER NOT NULL, saved TEXT, ${ADDED_COLUMNS.seats.join(", ")})`;
// An upsert, not `INSERT OR REPLACE`: SQLite's REPLACE deletes the old row first, which may count as a second row written.
export const PUT_ROOM =
  "INSERT INTO room (id, v, key_hash, created, until, lang, state, host_n, show, ends, opening, frozen, lifetime_end, written) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET v = excluded.v, key_hash = excluded.key_hash, created = excluded.created, until = excluded.until, lang = excluded.lang, state = excluded.state, host_n = excluded.host_n, show = excluded.show, ends = excluded.ends, opening = excluded.opening, frozen = excluded.frozen, lifetime_end = excluded.lifetime_end, written = excluded.written";
export const PUT_SEAT =
  "INSERT INTO seats (seat, name, hero, token_hash, gone, n, saved, written, renames, joins, free) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (seat) DO UPDATE SET name = excluded.name, hero = excluded.hero, token_hash = excluded.token_hash, gone = excluded.gone, n = excluded.n, saved = excluded.saved, written = excluded.written, renames = excluded.renames, joins = excluded.joins, free = excluded.free";

/** The `room` row as SQLite gives it back (an index signature, as `sql.exec` asks for). */
export interface RoomSql extends Record<string, SqlStorageValue> {
  v: number;
  key_hash: string;
  created: number;
  until: number;
  lang: string;
  state: string;
  host_n: number;
  show: string;
  ends: number | null;
  opening: number;
  frozen: string | null;
  /** 0 in a row written before the column existed. */
  lifetime_end: number;
  written: number;
}

/** A `seats` row as SQLite gives it back. */
export interface SeatSql extends Record<string, SqlStorageValue> {
  seat: number;
  name: string;
  hero: string;
  token_hash: string;
  gone: number;
  n: number;
  saved: string | null;
  written: number;
  renames: number;
  joins: number;
  free: number;
}

/**
 * Reads the `room` row.
 * @param row - the row as SQLite gives it back
 */
export function roomOf(row: RoomSql): RoomRow {
  // because these columns are written only by `putRoom` below, from a `RoomRow` online-core made
  const lang = row.lang as Lang;
  const state = row.state as RoomState;
  const show = JSON.parse(row.show) as Show;
  const frozen = row.frozen === null ? null : (JSON.parse(row.frozen) as Frozen);
  // A row written before the lifetime was kept: the room's own rule for it (the Worker's promise is at most this).
  const lifetimeEnd = row.lifetime_end > 0 ? row.lifetime_end : row.created + ROOM_LIFETIME_MS;
  return { v: row.v, keyHash: row.key_hash, created: row.created, until: row.until, lifetimeEnd, lang, state, hostN: row.host_n, show, ends: row.ends, opening: row.opening, frozen, written: row.written };
}

/**
 * Reads a seat's `saved` column: none, a list of answers (one per question on show), or — as written before a screen
 * asked several questions — one answer, read as a list of it.
 * @param text - the column's text
 */
export function savedOf(text: string | null): readonly HeldAnswer[] {
  if (text === null) return [];
  // because the column is written only by `putSeat` below, from `HeldAnswer`s online-core made
  const saved = JSON.parse(text) as HeldAnswer | HeldAnswer[];
  return Array.isArray(saved) ? saved : [saved];
}

/**
 * Writes a seat's `saved` column: `null` for none, else the list as JSON.
 * @param saved - the seat's confirmed answers
 */
export function savedText(saved: readonly HeldAnswer[]): string | null {
  return saved.length === 0 ? null : JSON.stringify(saved);
}

/**
 * Reads a `seats` row.
 * @param row - the row as SQLite gives it back
 */
export function seatOf(row: SeatSql): SeatRow {
  return { seat: row.seat, name: row.name, hero: row.hero, tokenHash: row.token_hash, gone: row.gone === 1, n: row.n, saved: savedOf(row.saved), written: row.written, renames: row.renames, joins: row.joins, free: row.free === 1 };
}


/**
 * Returns the values of {@link PUT_ROOM} for a room row, in its order.
 * @param row - the room's row
 */
export function roomValues(row: RoomRow): (string | number | null)[] {
  const frozen = row.frozen === null ? null : JSON.stringify(row.frozen);
  return [row.v, row.keyHash, row.created, row.until, row.lang, row.state, row.hostN, JSON.stringify(row.show), row.ends, row.opening, frozen, row.lifetimeEnd, row.written];
}

/**
 * Returns the values of {@link PUT_SEAT} for a seat row, in its order.
 * @param row - the seat's row
 */
export function seatValues(row: SeatRow): (string | number | null)[] {
  return [row.seat, row.name, row.hero, row.tokenHash, row.gone ? 1 : 0, row.n, savedText(row.saved), row.written, row.renames, row.joins, row.free ? 1 : 0];
}
