// What a room is made of and what it asks its shell to do (docs/online/ARCHITECTURE.md §4 "In SQLite / only in a
// socket's attachment", §5 "Room"): the rows kept in SQLite, the attachments kept on each socket, the events the shell
// hands in and the sends, closes and row writes `roomStep` hands back. Types and two small functions only.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import type { FrozenSet, HostDown, Lang, PhoneDown, PhoneQuestion, RoomState, Seat, Show } from "./protocol.ts";

/** One socket, named by the shell (any text that stays the same for the socket's life). */
export type ConnectionId = string;

/**
 * A confirmed answer to a question on show: which opening of the room, the question, its running number and the answer.
 * A seat holds one per question of the screen (a Golden pyramid's: up to `ASKS_MAX`).
 */
export interface HeldAnswer {
  /** The room's {@link RoomRow.opening} when it was given: an answer from an earlier opening of the same question never counts. */
  readonly opening: number;
  readonly q: string;
  readonly n: number;
  readonly given: Given | null;
}

/**
 * The answers the host's `lock` froze: the seats that answered, never a cleared (`null`) answer — the open question's,
 * and in `more` the other questions' on show. A row written before `more` existed reads the same.
 */
export interface Frozen extends FrozenSet {
  /**
   * In a round's sheet: its questions shown so far, their words cut — the list of a phone that reloads once the round is
   * over (room-questions.ts). The room's own: never sent to the host.
   */
  readonly asked?: readonly PhoneQuestion[];
}

/** The room's one row in SQLite. Never a raw key, token, right answer, point or address. */
export interface RoomRow {
  /** The protocol version the host created the room in; the room speaks it to everyone (SPEC B5). */
  readonly v: number;
  /** SHA-256 of the host key, as the shell writes it; the key itself is never kept. */
  readonly keyHash: string;
  readonly created: number;
  /** When the room is gone: {@link RoomRow.lifetimeEnd}, brought forward by `end` to `ROOM_AFTER_END_MS` later. */
  readonly until: number;
  /**
   * The latest the room may live: `until` as it was created. A `show` after `end` puts `until` back to it; `end` never
   * moves `until` past it. A row written before it existed reads as `created + ROOM_LIFETIME_MS`.
   */
  readonly lifetimeEnd: number;
  readonly lang: Lang;
  readonly state: RoomState;
  /** The last host frame written to this row; the host's socket holds the newer number between writes. */
  readonly hostN: number;
  readonly show: Show;
  /** The deadline the room stamped from the host's running clock; `null` with no clock or a paused one. */
  readonly ends: number | null;
  /** How many times a question was opened: it ties held answers to one opening. */
  readonly opening: number;
  /** The answers of the last lock. */
  readonly frozen: Frozen | null;
  /**
   * Rows written for this row and the alarm since the room was created, this write included (room-budget.ts); with the
   * seats' own counts, what the room has spent of `ROOM_ROWS_MAX`. A row written before it existed reads as 0.
   */
  readonly written: number;
}

/**
 * One row of the `seats` table. A seat the host removed, or that left after the lobby, stays as an empty, dead row so its
 * number is never given again (the host keeps that team's history); one that left in the lobby is `free`, and the next
 * join in the lobby takes it.
 */
export interface SeatRow {
  readonly seat: Seat;
  readonly name: string;
  readonly hero: string;
  /** SHA-256 of the seat token; "" once the seat is gone, which no hash equals. */
  readonly tokenHash: string;
  readonly gone: boolean;
  /** The seat's running number as last written. */
  readonly n: number;
  /**
   * The confirmed answers written when its socket closed before the lock (D1), one per question on show. The shell reads
   * a row written as one answer (before a screen asked several) as a list of it.
   */
  readonly saved: readonly HeldAnswer[];
  /** Rows written for this seat, this write included (room-budget.ts). Counts survive a reuse of the row. */
  readonly written: number;
  /** How many times its name or hero changed (`SEAT_RENAMES_MAX`); survives a reuse of the row. */
  readonly renames: number;
  /** How many joins took this row: 1, more when a seat left in the lobby was taken again (`ROOM_JOINS_MAX`). */
  readonly joins: number;
  /** Left in the lobby: dead (`gone`), and the next join in the lobby takes it. */
  readonly free: boolean;
}

/** Who a socket is: nobody yet, the host (once its key is checked) or a phone (seated once joined or back). */
export type SocketRole =
  | { readonly kind: "new" }
  | { readonly kind: "host"; readonly ready: boolean; readonly hostN: number }
  | { readonly kind: "phone"; readonly seat: Seat | null; readonly n: number; readonly held: readonly HeldAnswer[] };

/** A socket's attachment (≤ 16,384 bytes): its role, the frames of its rate window and its bad frames in a row. */
export interface Attachment {
  readonly role: SocketRole;
  readonly since: number;
  readonly frames: number;
  readonly bad: number;
}

/**
 * The whole room as `roomStep` sees it. `stored` is SQLite (the shell writes it only through {@link StoreOp}s);
 * `sockets` are the attachments, which the shell serializes again for every entry that is a new object after a step.
 */
export interface RoomData {
  readonly stored: { readonly room: RoomRow | null; readonly seats: Readonly<Record<Seat, SeatRow>> };
  readonly sockets: Readonly<Record<ConnectionId, Attachment>>;
}

/** What a secret is hashed for: the host's key, or a phone's token at `back`. */
export type HashFor = { readonly t: "host" } | { readonly t: "back"; readonly seat: Seat };
/** A join waiting for its new token: the name and hero as the phone sent them. */
export interface MintFor {
  readonly name: string;
  readonly hero: string;
}

/** What happens to a room. The shell parses nothing: a frame is its text as it arrived. */
export type RoomEvent =
  | { readonly type: "created"; readonly keyHash: string; readonly lang: Lang; readonly v: number }
  | { readonly type: "opened"; readonly conn: ConnectionId }
  | { readonly type: "frame"; readonly conn: ConnectionId; readonly text: string }
  | { readonly type: "closed"; readonly conn: ConnectionId }
  | { readonly type: "alarm" }
  /** The SHA-256 the shell computed for an {@link Out} `hash`. */
  | { readonly type: "hashed"; readonly conn: ConnectionId; readonly hash: string; readonly for: HashFor }
  /** A new seat token (16 random bytes, base64url) and its SHA-256, for an {@link Out} `mint`. */
  | { readonly type: "minted"; readonly conn: ConnectionId; readonly token: string; readonly tokenHash: string; readonly for: MintFor };

/** Why the room closes a socket, for the shell's log. */
export type CloseWhy = "bye" | "bad" | "rate" | "left" | "key";

/** What the shell does after a step, in order. */
export type Out =
  | { readonly kind: "host"; readonly to: ConnectionId; readonly message: HostDown }
  | { readonly kind: "phone"; readonly to: ConnectionId; readonly message: PhoneDown }
  | { readonly kind: "close"; readonly to: ConnectionId; readonly why: CloseWhy }
  /** Hash `secret` with SHA-256, then hand in a `hashed` event; the secret is never kept. */
  | { readonly kind: "hash"; readonly to: ConnectionId; readonly secret: string; readonly for: HashFor }
  /** Draw a seat token, hash it, then hand in a `minted` event. */
  | { readonly kind: "mint"; readonly to: ConnectionId; readonly for: MintFor };

/**
 * Why a room is wiped: its time is up, the host gave up (`ended`), or it would have written more than its rows allow
 * (`spent`, room-budget.ts).
 */
export type WipeWhy = "expired" | "ended" | "spent";

/** A write to SQLite or the alarm. `deleteAll` is the storage's `deleteAll()` and `deleteAlarm()`. */
export type StoreOp =
  | { readonly op: "putRoom"; readonly row: RoomRow }
  | { readonly op: "putSeat"; readonly row: SeatRow }
  | { readonly op: "setAlarm"; readonly at: number }
  | { readonly op: "deleteAll"; readonly rows: number; readonly why: WipeWhy };

/** What one step returns. */
export interface RoomStepped {
  readonly room: RoomData;
  readonly out: readonly Out[];
  readonly store: readonly StoreOp[];
}

/** A room before `created`, or after it is wiped: no rows, no sockets. */
export const EMPTY_ROOM: RoomData = { stored: { room: null, seats: {} }, sockets: {} };

/**
 * Counts the rows one write costs against the daily allowance (ARCHITECTURE §4 "Rows written"): a row put is one,
 * setting the alarm is one, deleting everything is one per row deleted (how Cloudflare counts `deleteAll()`: not
 * verified, STACK:174). The one rule: {@link rowsWritten} and the room's own count (room-budget.ts) both use it.
 * @param op - one write
 */
export function rowsOf(op: StoreOp): number {
  return op.op === "deleteAll" ? op.rows : 1;
}

/**
 * Counts the rows a step's writes cost against the daily allowance, by {@link rowsOf}.
 * @param store - the writes of one or more steps
 */
export function rowsWritten(store: readonly StoreOp[]): number {
  return store.reduce((sum, op) => sum + rowsOf(op), 0);
}
