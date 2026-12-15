// A room's SQLite (docs/online/ARCHITECTURE.md §4 "In SQLite", §5 "Room"): the tables `room` (one row) and `seats`, read
// once when the object wakes and written only through online-core's `StoreOp`s. It also counts the rows it writes — the
// free plan's tightest limit (STACK contradiction 1) — so a game's cost can be measured and logged.
import type { HeldAnswer, Frozen, Lang, RoomRow, RoomState, Seat, SeatRow, Show, StoreOp } from "@simeonts/quizzard-quiz-online-core";

const ROOM_TABLE =
  "CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), v INTEGER NOT NULL, key_hash TEXT NOT NULL, created INTEGER NOT NULL, until INTEGER NOT NULL, lang TEXT NOT NULL, state TEXT NOT NULL, host_n INTEGER NOT NULL, show TEXT NOT NULL, ends INTEGER, opening INTEGER NOT NULL, frozen TEXT)";
const SEATS_TABLE =
  "CREATE TABLE IF NOT EXISTS seats (seat INTEGER PRIMARY KEY, name TEXT NOT NULL, hero TEXT NOT NULL, token_hash TEXT NOT NULL, gone INTEGER NOT NULL, n INTEGER NOT NULL, saved TEXT)";
// An upsert, not `INSERT OR REPLACE`: SQLite's REPLACE deletes the old row first, which may count as a second row written.
const PUT_ROOM =
  "INSERT INTO room (id, v, key_hash, created, until, lang, state, host_n, show, ends, opening, frozen) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET v = excluded.v, key_hash = excluded.key_hash, created = excluded.created, until = excluded.until, lang = excluded.lang, state = excluded.state, host_n = excluded.host_n, show = excluded.show, ends = excluded.ends, opening = excluded.opening, frozen = excluded.frozen";
const PUT_SEAT =
  "INSERT INTO seats (seat, name, hero, token_hash, gone, n, saved) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (seat) DO UPDATE SET name = excluded.name, hero = excluded.hero, token_hash = excluded.token_hash, gone = excluded.gone, n = excluded.n, saved = excluded.saved";

/** The `room` row as SQLite gives it back (an index signature, as `sql.exec` asks for). */
interface RoomSql extends Record<string, SqlStorageValue> {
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
}

/** A `seats` row as SQLite gives it back. */
interface SeatSql extends Record<string, SqlStorageValue> {
  seat: number;
  name: string;
  hero: string;
  token_hash: string;
  gone: number;
  n: number;
  saved: string | null;
}

/** The stored half of online-core's `RoomData`. */
export interface Stored {
  readonly room: RoomRow | null;
  readonly seats: Readonly<Record<Seat, SeatRow>>;
}

/** Rows written so far, by what wrote them (STACK §2: every write, every row deleted and every `setAlarm()` is one). */
export interface RowsWritten {
  /** Rows SQLite reports for the room's and seats' writes (the cursor's `rowsWritten`), including creating the tables. */
  readonly sql: number;
  readonly alarms: number;
  /** Rows deleted by `deleteAll()`, as the machine counts them: the runtime gives no count for it. */
  readonly deleted: number;
}

function roomOf(row: RoomSql): RoomRow {
  // because these columns are written only by `putRoom` below, from a `RoomRow` online-core made
  const lang = row.lang as Lang;
  const state = row.state as RoomState;
  const show = JSON.parse(row.show) as Show;
  const frozen = row.frozen === null ? null : (JSON.parse(row.frozen) as Frozen);
  return { v: row.v, keyHash: row.key_hash, created: row.created, until: row.until, lang, state, hostN: row.host_n, show, ends: row.ends, opening: row.opening, frozen };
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

function seatOf(row: SeatSql): SeatRow {
  return { seat: row.seat, name: row.name, hero: row.hero, tokenHash: row.token_hash, gone: row.gone === 1, n: row.n, saved: savedOf(row.saved) };
}

/** One room's SQLite tables and alarm, written only through `StoreOp`s, with a count of the rows written. */
export class RoomStore {
  private readonly storage: DurableObjectStorage;
  private tables = false;
  private written: RowsWritten = { sql: 0, alarms: 0, deleted: 0 };

  /**
   * Wraps a Durable Object's storage.
   * @param storage - `ctx.storage` of the room
   */
  constructor(storage: DurableObjectStorage) {
    this.storage = storage;
  }

  /** Rows written by this instance since it woke, by kind. */
  get rows(): RowsWritten {
    return this.written;
  }

  /** Rows written by this instance since it woke, all kinds together. */
  get rowsTotal(): number {
    return this.written.sql + this.written.alarms + this.written.deleted;
  }

  /**
   * Reads the room's rows; a PIN never claimed has no tables, and reading creates none (a stranger's guess writes nothing).
   * @returns the row (or `null`) and the seats by number
   */
  load(): Stored {
    const sql = this.storage.sql;
    this.tables = sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'room'").toArray().length > 0;
    if (!this.tables) return { room: null, seats: {} };
    const room = sql.exec<RoomSql>("SELECT * FROM room").toArray()[0];
    const seats: Record<Seat, SeatRow> = {};
    for (const row of sql.exec<SeatSql>("SELECT * FROM seats")) seats[row.seat] = seatOf(row);
    return { room: room === undefined ? null : roomOf(room), seats };
  }

  /**
   * Applies one step's writes in order: rows, the alarm, and the wipe (`deleteAll()` and `deleteAlarm()`, STACK §2).
   * @param ops - the step's `StoreOp`s
   */
  async apply(ops: readonly StoreOp[]): Promise<void> {
    for (const op of ops) {
      switch (op.op) {
        case "putRoom":
          this.putRoom(op.row);
          break;
        case "putSeat":
          this.putSeat(op.row);
          break;
        case "setAlarm":
          await this.storage.setAlarm(op.at);
          this.count({ alarms: 1 });
          break;
        case "deleteAll":
          await this.deleteAll(op.rows);
          break;
      }
    }
  }

  /**
   * Deletes everything the room holds, the alarm too (also when the machine had no rows to delete).
   * @param rows - the rows deleted, as the machine counts them
   */
  async deleteAll(rows = 0): Promise<void> {
    await this.storage.deleteAll();
    await this.storage.deleteAlarm();
    this.tables = false;
    this.count({ deleted: rows });
  }

  private ensureTables(): void {
    if (this.tables) return;
    this.write(ROOM_TABLE);
    this.write(SEATS_TABLE);
    this.tables = true;
  }

  private putRoom(row: RoomRow): void {
    this.ensureTables();
    const frozen = row.frozen === null ? null : JSON.stringify(row.frozen);
    this.write(PUT_ROOM, row.v, row.keyHash, row.created, row.until, row.lang, row.state, row.hostN, JSON.stringify(row.show), row.ends, row.opening, frozen);
  }

  private putSeat(row: SeatRow): void {
    this.ensureTables();
    this.write(PUT_SEAT, row.seat, row.name, row.hero, row.tokenHash, row.gone ? 1 : 0, row.n, savedText(row.saved));
  }

  private write(query: string, ...bindings: (string | number | null)[]): void {
    const cursor = this.storage.sql.exec(query, ...bindings);
    // because a cursor's counts are final only once it has run to its end
    cursor.toArray();
    this.count({ sql: cursor.rowsWritten });
  }

  private count(more: Partial<RowsWritten>): void {
    const { sql, alarms, deleted } = this.written;
    this.written = { sql: sql + (more.sql ?? 0), alarms: alarms + (more.alarms ?? 0), deleted: deleted + (more.deleted ?? 0) };
  }
}
