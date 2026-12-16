// A room's SQLite (docs/online/ARCHITECTURE.md §4 "In SQLite", §5 "Room"): the tables `room` (one row) and `seats`, read
// once when the object wakes and written only through online-core's `StoreOp`s. It also counts the rows it writes — the
// free plan's tightest limit (STACK contradiction 1) — so a game's cost can be measured and logged.
import type { RoomRow, Seat, SeatRow, StoreOp } from "@simeonts/quizzard-quiz-online-core";
import { ADDED_COLUMNS, PUT_ROOM, PUT_SEAT, ROOM_TABLE, type RoomSql, SEATS_TABLE, type SeatSql, roomOf, roomValues, seatOf, seatValues } from "./store-rows.ts";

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
    this.addColumns();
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

  /** Adds the {@link ADDED_COLUMNS} a table made before them lacks (reading the schema writes nothing). */
  private addColumns(): void {
    for (const [table, columns] of Object.entries(ADDED_COLUMNS)) {
      const have = new Set(this.storage.sql.exec<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`).toArray().map((column) => column.name));
      for (const column of columns) {
        const name = column.split(" ")[0] ?? "";
        if (!have.has(name)) this.write(`ALTER TABLE ${table} ADD COLUMN ${column}`);
      }
    }
  }

  private ensureTables(): void {
    if (this.tables) return;
    this.write(ROOM_TABLE);
    this.write(SEATS_TABLE);
    this.tables = true;
  }

  private putRoom(row: RoomRow): void {
    this.ensureTables();
    this.write(PUT_ROOM, ...roomValues(row));
  }

  private putSeat(row: SeatRow): void {
    this.ensureTables();
    this.write(PUT_SEAT, ...seatValues(row));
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
