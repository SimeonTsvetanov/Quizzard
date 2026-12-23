// The Durable Object `Desk`, one for the whole relay (named "desk"): everything the relay keeps that is not one device's
// — the pairing codes (hashed, with their end), the wrong codes an address typed, the sign-in library's records (kv.ts:
// clients, grants and tokens, all hashed or encrypted by the library) and the day's counts. It is also the one place the
// day's budget is kept: every row the relay writes is counted here, and past `ROWS_PER_DAY` nothing new is written
// (docs/agents/PLAN.md §0a fence 4: the rooms share the account's 100,000 rows a day; the relay is cut first).
// Nothing of a quiz ever reaches this object. The clock is an argument, so tests can turn the day.
import { CODE_TRIES_WINDOW_MS } from "@simeonts/quizzard-quiz-agent-link";
import { DurableObject } from "cloudflare:workers";
import { readCaps } from "./caps.ts";
import { hashSecret, newId } from "./secret.ts";

/** The name of the one `Desk` object every Worker asks. */
export const DESK_NAME = "desk";
/**
 * Rows a link may write in its own `Device` object, counted here when the link is taken (the desk cannot see them): the
 * tool list when it changed and the day's calls when the socket closes — and, the first time a device is seen, what
 * making its table costs (an allowance of 2, as the rooms measured for a table in workerd).
 */
export const LINK_ROWS = 4;
/** Rows a block of calls costs: the day's count here (the device keeps its own on the app's socket, not in a row). */
const LEASE_ROWS = 1;
/** Expired sign-in records deleted before a new one is written: old rows go as new ones come. */
const SWEEP = 8;
const MS = 1_000;

/** A UTC day's counts. */
export interface DayCounts {
  readonly day: string;
  /** App sockets taken. */
  readonly links: number;
  /** Calls handed out to devices, in blocks. */
  readonly calls: number;
  /** Rows written by the relay, the devices' share included. */
  readonly rows: number;
}

/** What the desk says to a typed code. */
export type Redeemed =
  /** The code was right: it is used up, and this is its device (the SHA-256 of the device key). */
  | { readonly kind: "ok"; readonly device: string }
  /** No such code, or its time is up; `left` more tries before the address waits. */
  | { readonly kind: "wrong"; readonly left: number }
  /** Too many wrong codes from this address: the code was not looked at. */
  | { readonly kind: "wait"; readonly seconds: number };

/** What the desk says to a new link. */
export type LinkTaken = { readonly ok: true; readonly links: number } | { readonly ok: false; readonly why: "links" | "rows" };

/** One key of a list of sign-in records. */
export interface KvKey {
  readonly name: string;
  /** When the record ends, in seconds since the epoch; `null` = never. */
  readonly expires: number | null;
  /** The key's metadata as JSON text; `null` = none. */
  readonly meta: string | null;
}

/** A page of a list of sign-in records. */
export interface KvPage {
  readonly keys: readonly KvKey[];
  /** The last key's name when there are more, for the next page. */
  readonly cursor: string | null;
}

/**
 * Returns the UTC day of a moment as `YYYY-MM-DD`.
 * @param now - milliseconds since the epoch
 */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

type DayRow = DayCounts & { readonly salt: string } & Record<string, SqlStorageValue>;

/** The Durable Object that keeps the codes, the sign-in records and the day's counts. */
export class Desk extends DurableObject<Env> {
  /**
   * Runs at every wake: the tables are made once.
   * @param ctx - the desk's state
   * @param env - the Worker's bindings
   */
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, links INTEGER NOT NULL, calls INTEGER NOT NULL, rows INTEGER NOT NULL, salt TEXT NOT NULL) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS codes (hash TEXT PRIMARY KEY, device TEXT NOT NULL, until INTEGER NOT NULL) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS tries (who TEXT PRIMARY KEY, start INTEGER NOT NULL, n INTEGER NOT NULL) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER, meta TEXT) WITHOUT ROWID");
  }

  /** Runs a statement that writes and returns the rows it wrote. */
  private write(statement: string, ...bindings: SqlStorageValue[]): number {
    return this.ctx.storage.sql.exec(statement, ...bindings).rowsWritten;
  }

  /**
   * The day's row, made at the day's first step: the days before go then, with the wrong codes counted under their salt
   * (an address is kept only as its SHA-256 with the day's salt, as the rooms' gate keeps an opener).
   */
  private today(now: number): DayRow {
    const sql = this.ctx.storage.sql;
    const day = utcDay(now);
    const kept = sql.exec<DayRow>("SELECT day, links, calls, rows, salt FROM days WHERE day = ?", day).toArray()[0];
    if (kept !== undefined) return kept;
    const cleared = this.write("DELETE FROM days WHERE day < ?", day) + this.write("DELETE FROM tries");
    const row = { day, links: 0, calls: 0, rows: cleared + 1, salt: newId() };
    sql.exec("INSERT INTO days (day, links, calls, rows, salt) VALUES (?, 0, 0, ?, ?)", day, row.rows, row.salt);
    return row;
  }

  /** Adds rows to the day's count; the count's own row is one of them. */
  private charge(day: string, rows: number): void {
    this.ctx.storage.sql.exec("UPDATE days SET rows = rows + ? WHERE day = ?", rows + 1, day);
  }

  /** Whether the day's rows are used up (`ROWS_PER_DAY`). */
  private isFull(day: DayRow): boolean {
    return day.rows >= readCaps(this.env).rowsPerDay;
  }

  /**
   * The day's counts as they stand.
   * @param now - milliseconds since the epoch; the caller's clock
   */
  counts(now: number): DayCounts {
    const { day, links, calls, rows } = this.today(now);
    return { day, links, calls, rows };
  }

  /**
   * Counts one more link (an app's socket whose `hello` was right), unless the day has its links or its rows.
   * @param now - milliseconds since the epoch; the caller's clock
   */
  takeLink(now: number): LinkTaken {
    const day = this.today(now);
    if (day.links >= readCaps(this.env).linksPerDay) return { ok: false, why: "links" };
    if (this.isFull(day)) return { ok: false, why: "rows" };
    this.ctx.storage.sql.exec("UPDATE days SET links = links + 1, rows = rows + ? WHERE day = ?", LINK_ROWS + 1, day.day);
    return { ok: true, links: day.links + 1 };
  }

  /**
   * Hands a device a block of calls for the day, as many as are left of `CALLS_PER_DAY`.
   * @param want - how many the device asks for
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns how many it may pass on: `want`, fewer, or 0 when the day's calls or rows are used up
   */
  takeCalls(want: number, now: number): number {
    const day = this.today(now);
    const granted = Math.min(want, readCaps(this.env).callsPerDay - day.calls);
    if (!(granted > 0) || this.isFull(day)) return 0;
    this.ctx.storage.sql.exec("UPDATE days SET calls = calls + ?, rows = rows + ? WHERE day = ?", granted, LEASE_ROWS, day.day);
    return granted;
  }

  /**
   * Keeps a new pairing code for a device; the device's earlier code and every code whose time is up go.
   * @param device - the SHA-256 of the device key
   * @param codeHash - the SHA-256 of the code; the code itself never reaches the desk
   * @param until - when the code ends, in milliseconds since the epoch
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns `false` when the day's rows are used up: nothing was kept
   */
  issueCode(device: string, codeHash: string, until: number, now: number): boolean {
    const day = this.today(now);
    if (this.isFull(day)) return false;
    const gone = this.write("DELETE FROM codes WHERE device = ? OR until <= ?", device, now);
    this.charge(day.day, gone + this.write("INSERT OR REPLACE INTO codes (hash, device, until) VALUES (?, ?, ?)", codeHash, device, until));
    return true;
  }

  /**
   * Looks at a typed code: a right one is used up and names its device; a wrong one is counted against the address.
   * @param codeHash - the SHA-256 of what was typed
   * @param address - the connecting address as the rate limits key it; hashed here with the day's salt, never stored
   * @param now - milliseconds since the epoch; the caller's clock
   */
  async redeemCode(codeHash: string, address: string, now: number): Promise<Redeemed> {
    const who = await hashSecret(`${this.today(now).salt}|${address}`);
    // No `await` below: the object runs one call at a time, so reading and counting cannot interleave.
    const sql = this.ctx.storage.sql;
    const day = this.today(now);
    const limit = readCaps(this.env).codeTries;
    const tried = sql.exec<{ start: number; n: number }>("SELECT start, n FROM tries WHERE who = ?", who).toArray()[0];
    const counted = tried !== undefined && now - tried.start < CODE_TRIES_WINDOW_MS && now >= tried.start ? tried : null;
    if (counted !== null && counted.n >= limit) return { kind: "wait", seconds: Math.ceil((counted.start + CODE_TRIES_WINDOW_MS - now) / MS) };
    const code = sql.exec<{ device: string; until: number }>("SELECT device, until FROM codes WHERE hash = ?", codeHash).toArray()[0];
    if (code !== undefined && now < code.until) {
      this.charge(day.day, this.write("DELETE FROM codes WHERE hash = ?", codeHash));
      return { kind: "ok", device: code.device };
    }
    const n = (counted?.n ?? 0) + 1;
    // Past the day's rows a wrong code is still refused, only not counted: a guesser cannot spend the rooms' rows.
    if (!this.isFull(day)) {
      const gone = this.write("DELETE FROM tries WHERE start <= ?", now - CODE_TRIES_WINDOW_MS);
      this.charge(day.day, gone + this.write("INSERT OR REPLACE INTO tries (who, start, n) VALUES (?, ?, ?)", who, counted?.start ?? now, n));
    }
    return { kind: "wrong", left: Math.max(0, limit - n) };
  }

  /**
   * Deletes a device's waiting code ("Disconnect").
   * @param device - the SHA-256 of the device key
   * @param now - milliseconds since the epoch; the caller's clock
   */
  forgetCodes(device: string, now: number): void {
    const gone = this.write("DELETE FROM codes WHERE device = ?", device);
    if (gone > 0) this.charge(this.today(now).day, gone);
  }

  /**
   * Reads a sign-in record.
   * @param key - the record's key
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns its text; `null` when there is none or its time is up
   */
  kvGet(key: string, now: number): string | null {
    const row = this.ctx.storage.sql.exec<{ value: string }>("SELECT value FROM kv WHERE key = ? AND (expires IS NULL OR expires > ?)", key, Math.floor(now / MS)).toArray()[0];
    return row?.value ?? null;
  }

  /**
   * Writes a sign-in record; a few whose time is up go first.
   * @param key - the record's key
   * @param value - its text
   * @param expires - when it ends, in seconds since the epoch; `null` = never
   * @param meta - the key's metadata as JSON; `null` = none
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns `false` when the day's rows are used up: nothing was written
   */
  kvPut(key: string, value: string, expires: number | null, meta: string | null, now: number): boolean {
    const day = this.today(now);
    if (this.isFull(day)) return false;
    const gone = this.write("DELETE FROM kv WHERE key IN (SELECT key FROM kv WHERE expires IS NOT NULL AND expires <= ? LIMIT ?)", Math.floor(now / MS), SWEEP);
    this.charge(day.day, gone + this.write("INSERT OR REPLACE INTO kv (key, value, expires, meta) VALUES (?, ?, ?, ?)", key, value, expires, meta));
    return true;
  }

  /**
   * Deletes a sign-in record; always done, also past the day's rows (a revoked sign-in must end).
   * @param key - the record's key
   * @param now - milliseconds since the epoch; the caller's clock
   */
  kvDelete(key: string, now: number): void {
    const gone = this.write("DELETE FROM kv WHERE key = ?", key);
    if (gone > 0) this.charge(this.today(now).day, gone);
  }

  /**
   * Lists the keys of sign-in records in the order of their names.
   * @param prefix - only keys that start so
   * @param limit - the most keys of a page
   * @param after - the cursor of the page before; `null` = from the start
   * @param now - milliseconds since the epoch; the caller's clock
   */
  kvList(prefix: string, limit: number, after: string | null, now: number): KvPage {
    const rows = this.ctx.storage.sql
      .exec<{ key: string; expires: number | null; meta: string | null }>(
        "SELECT key, expires, meta FROM kv WHERE substr(key, 1, ?) = ? AND key > ? AND (expires IS NULL OR expires > ?) ORDER BY key LIMIT ?",
        prefix.length, prefix, after ?? "", Math.floor(now / MS), limit + 1,
      )
      .toArray();
    const keys = rows.slice(0, limit).map((row): KvKey => ({ name: row.key, expires: row.expires, meta: row.meta }));
    return { keys, cursor: rows.length > limit ? (keys.at(-1)?.name ?? null) : null };
  }
}
