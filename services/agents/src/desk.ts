// The Durable Object `Desk`, one for the whole relay (named "desk"): everything the relay keeps that is not one device's
// — the pairing codes (hashed, with their end), the wrong codes an address typed, the sign-in library's records (kv.ts:
// clients, grants and tokens, all hashed or encrypted by the library) and the day's counts. It is also the one place the
// day's budget is kept: every row the relay writes is counted here, and past `ROWS_PER_DAY` nothing new is written
// (docs/agents/PLAN.md §0a fence 4: the rooms share the account's 100,000 rows a day; the relay is cut first).
// Nothing of a quiz ever reaches this object. The clock is an argument, so tests can turn the day.
// What has an end goes by itself: one alarm, set for the start of the next UTC day whenever a day's row is made, deletes
// the ended day's counts, address hashes and wrong tries, and every code and sign-in record whose time is up — nobody
// has to come back the next day for that. With no day's row left it rings again only when the next record ends.
// What a stranger can make it READ is bounded too (the account has 5,000,000 rows read a day): every statement finds its
// rows by a key or an index — the sign-in records by a range of their key, the expired ones by the index on their end.
import { CODE_TRIES_WINDOW_MS } from "@simeonts/quizzard-quiz-agent-link";
import { DurableObject } from "cloudflare:workers";
import { readCaps } from "./caps.ts";
import { hashSecret, newId } from "./secret.ts";

/** The name of the one `Desk` object every Worker asks. */
export const DESK_NAME = "desk";
/**
 * Rows a link may write in its own `Device` object, counted here when the socket is taken (the desk cannot see them):
 * the alarm that ends a socket without a `hello` and, when that has rung, the alarm set again for the look at the
 * record itself (device.ts: one alarm per object); the device's count of the day's links, the tool list when it changed
 * and the day's calls when the socket closes — and, the first time a device is seen, what making its table costs (an
 * allowance of 2, as the rooms measured for a table in workerd). What a device writes on a later day, when that alarm
 * rings (scripts/cost.ts `deviceEndRows`), is not counted here: the deploy's guard adds it to the day.
 */
export const LINK_ROWS = 7;
/** For how long after a counted link a device's next links are not counted again (an app that reconnects), in ms. */
export const RELINK_WINDOW_MS = 600_000;
/** How many links of a device go uncounted in that time; past it the next one is counted, and the time starts again. */
export const RELINK_FREE_MAX = 20;
/**
 * Rows a sign-in may write in its device's object, counted here when its code is taken: the question kept for the app,
 * the alarm that ends it unanswered and the alarm set again when that has rung, the answer, and its removal one day.
 */
export const SIGN_IN_ROWS = 5;
/** Rows a device writes when it keeps a quiz for its closed app: the sealed quiz, the list of what waits, the alarm. */
export const INBOX_ROWS = 3;
/** The name the day's kept quizzes are counted under in `takers`; the others there are hashes of 43 characters. */
const INBOX_TAKER = "inbox";
/**
 * How long a client that registered itself is kept before anybody signed in with it, in seconds: one day. A
 * registration is free to make and holds a name a stranger chose; one that led to a sign-in is kept as long as the
 * sign-in library asks (oauth.ts `CLIENT_TTL_SECONDS`).
 */
export const UNUSED_CLIENT_SECONDS = 86_400;
/** Rows a block of calls costs: the day's count here (the device keeps its own on the app's socket, not in a row). */
const LEASE_ROWS = 1;
/** Expired sign-in records deleted before a new one is written: old rows go as new ones come. */
const SWEEP = 8;
/** Expired sign-in records the alarm deletes at a time; when there were that many it rings again in a minute. */
const CLEAR_MAX = 500;
/** How long after a day's start, or a record's end, the alarm rings, and the soonest it rings again, in ms. */
const ALARM_SLACK_MS = 5_000;
const ALARM_AGAIN_MS = 60_000;
const MS = 1_000;
const DAY_MS = 86_400_000;
/** The prefix of a registered client's record in the sign-in library's storage. */
const CLIENT_PREFIX = "client:";
/** A text that sorts after every key with a given prefix, when put behind the prefix. */
const LAST = "\u{10FFFF}";

/** A UTC day's counts. */
export interface DayCounts {
  readonly day: string;
  /** App sockets taken. */
  readonly links: number;
  /** Calls handed out to devices, in blocks. */
  readonly calls: number;
  /** Rows written by the relay, the devices' share included. */
  readonly rows: number;
  /** Milliseconds devices may be kept awake by waiting calls, as handed out and not given back. */
  readonly wait: number;
  /** Wrong pairing codes typed, everyone together. */
  readonly wrong: number;
  /** Clients that registered themselves. */
  readonly registrations: number;
}

/** What the desk hands a device for its next calls. */
export interface Leased {
  /** Calls it may pass on. */
  readonly calls: number;
  /** Milliseconds its calls may wait for the app. */
  readonly wait: number;
}

/** What the desk says to a typed code. */
export type Redeemed =
  /** The code was right: it is used up, and this is its device (the SHA-256 of the device key). */
  | { readonly kind: "ok"; readonly device: string }
  /** No such code, or its time is up; `left` more tries before the address waits. */
  | { readonly kind: "wrong"; readonly left: number }
  /** Too many wrong codes, from this address or today from everyone: the code was not looked at. */
  | { readonly kind: "wait"; readonly seconds: number }
  /** The day's rows are used up: no sign-in can be kept, so the code was not looked at. */
  | { readonly kind: "full" };

/** What the desk says to a new link. */
export type LinkTaken = { readonly ok: true; readonly links: number } | { readonly ok: false; readonly why: "links" | "rows" | "address" };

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
    // `tally`, not the `days` of the first draft: a local store of that draft keeps its table, and this one starts clean.
    sql.exec("CREATE TABLE IF NOT EXISTS tally (day TEXT PRIMARY KEY, links INTEGER NOT NULL, calls INTEGER NOT NULL, rows INTEGER NOT NULL, wait INTEGER NOT NULL, wrong INTEGER NOT NULL, registrations INTEGER NOT NULL, salt TEXT NOT NULL) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS takers (who TEXT PRIMARY KEY, n INTEGER NOT NULL, at INTEGER NOT NULL DEFAULT 0, free INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS codes (hash TEXT PRIMARY KEY, device TEXT NOT NULL, until INTEGER NOT NULL) WITHOUT ROWID");
    sql.exec("CREATE INDEX IF NOT EXISTS codes_device ON codes (device)");
    sql.exec("CREATE INDEX IF NOT EXISTS codes_until ON codes (until)");
    sql.exec("CREATE TABLE IF NOT EXISTS tries (who TEXT PRIMARY KEY, start INTEGER NOT NULL, n INTEGER NOT NULL) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER, meta TEXT) WITHOUT ROWID");
    // Only records that end are in it: the sweep reads the oldest ends and nothing else.
    sql.exec("CREATE INDEX IF NOT EXISTS kv_expires ON kv (expires) WHERE expires IS NOT NULL");
  }

  /**
   * Clears what is over, once a day and without anyone asking: the ended day's counts, address hashes and wrong tries,
   * the codes and the sign-in records whose time is up. Its rows are counted on the day it runs when that day has a row
   * or must get one (something of a used day is cleared); a lone count of a day nobody used after goes without a new
   * day's row being made for it, so that an unused relay comes to rest (scripts/cost.ts `deskAlarmRows`).
   */
  override async alarm(): Promise<void> {
    const now = Date.now();
    const sql = this.ctx.storage.sql;
    const day = utcDay(now);
    const at = Math.floor(now / MS);
    const codes = this.write("DELETE FROM codes WHERE until <= ?", now);
    // By the index on `expires`, oldest first; a record is two rows, itself and its entry there.
    const records = this.write("DELETE FROM kv WHERE key IN (SELECT key FROM kv WHERE expires IS NOT NULL AND expires <= ? ORDER BY expires LIMIT ?)", at, CLEAR_MAX);
    const isMore = sql.exec("SELECT 1 FROM kv WHERE expires IS NOT NULL AND expires <= ? LIMIT 1", at).toArray().length > 0;
    const hasToday = sql.exec("SELECT 1 FROM tally WHERE day = ?", day).toArray().length > 0;
    const isUsed = sql.exec("SELECT 1 FROM takers LIMIT 1").toArray().length > 0 || sql.exec("SELECT 1 FROM tries LIMIT 1").toArray().length > 0;
    // `today` makes the day's row when there is none, clears the days before and counts what that wrote.
    if (hasToday || isUsed || codes + records > 0) this.charge(this.today(now).day, codes + records);
    else this.write("DELETE FROM tally WHERE day < ?", day);
    await this.arm(now, isMore ? now + ALARM_AGAIN_MS : null);
  }

  /**
   * Sets the alarm to when something next ends by itself, unless it is set to then or sooner: the start of the next
   * UTC day while a day's row is kept; else the end of the next code or sign-in record; else not at all.
   * @param now - milliseconds since the epoch
   * @param sooner - a moment the alarm must ring at the latest, or `null`
   */
  private async arm(now: number, sooner: number | null = null): Promise<void> {
    const sql = this.ctx.storage.sql;
    const moments = sooner === null ? [] : [sooner];
    if (sql.exec("SELECT 1 FROM tally LIMIT 1").toArray().length > 0) moments.push((Math.floor(now / DAY_MS) + 1) * DAY_MS + ALARM_SLACK_MS);
    else {
      const record = sql.exec<{ expires: number }>("SELECT expires FROM kv WHERE expires IS NOT NULL ORDER BY expires LIMIT 1").toArray()[0];
      const code = sql.exec<{ until: number }>("SELECT until FROM codes ORDER BY until LIMIT 1").toArray()[0];
      if (record !== undefined) moments.push(Math.max(now + ALARM_AGAIN_MS, record.expires * MS + ALARM_SLACK_MS));
      if (code !== undefined) moments.push(Math.max(now + ALARM_AGAIN_MS, code.until + ALARM_SLACK_MS));
    }
    if (moments.length === 0) return;
    const next = Math.min(...moments);
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > next) await this.ctx.storage.setAlarm(next);
  }

  /** Runs a statement that writes and returns the rows it wrote. */
  private write(statement: string, ...bindings: SqlStorageValue[]): number {
    return this.ctx.storage.sql.exec(statement, ...bindings).rowsWritten;
  }

  /**
   * The day's row, made at the day's first step: the days before go then, with the wrong codes counted under their salt
   * (an address is kept only as its SHA-256 with the day's salt, as the rooms' gate keeps an opener) — when the alarm
   * has not cleared them already, at the day's start.
   */
  private today(now: number): DayRow {
    const sql = this.ctx.storage.sql;
    const day = utcDay(now);
    const kept = sql.exec<DayRow>("SELECT day, links, calls, rows, wait, wrong, registrations, salt FROM tally WHERE day = ?", day).toArray()[0];
    if (kept !== undefined) return kept;
    const cleared = this.write("DELETE FROM tally WHERE day < ?", day) + this.write("DELETE FROM tries") + this.write("DELETE FROM takers");
    // Two rows of its own: the day's row, and the alarm that will clear this day when it is over.
    const row = { day, links: 0, calls: 0, rows: cleared + 2, wait: 0, wrong: 0, registrations: 0, salt: newId() };
    sql.exec("INSERT INTO tally (day, links, calls, rows, wait, wrong, registrations, salt) VALUES (?, 0, 0, ?, 0, 0, 0, ?)", day, row.rows, row.salt);
    // Not awaited: the callers count without a pause, and the alarm is written with what they write (or not at all).
    this.ctx.waitUntil(this.arm(now));
    return row;
  }

  /** Adds rows to the day's count; the count's own row is one of them. */
  private charge(day: string, rows: number): void {
    this.ctx.storage.sql.exec("UPDATE tally SET rows = rows + ? WHERE day = ?", rows + 1, day);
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
    const { day, links, calls, rows, wait, wrong, registrations } = this.today(now);
    return { day, links, calls, rows, wait, wrong, registrations };
  }

  /**
   * Counts one more link (an app's socket, taken before its device's object is asked), unless the day has its links or
   * its rows, or the address has its own of the day. The address and the device are kept only as SHA-256 with the
   * day's salt. A device that took a link a short while ago takes its next ones without a count ({@link RELINK_WINDOW_MS},
   * at most {@link RELINK_FREE_MAX}): an app on a poor connection opens its socket again and again, and that is one
   * link of the day, not twenty. Their rows are still counted.
   * @param address - the connecting address as the rate limits key it; never stored
   * @param device - the SHA-256 of the device key the socket was asked for
   * @param now - milliseconds since the epoch; the caller's clock
   */
  async takeLink(address: string, device: string, now: number): Promise<LinkTaken> {
    const who = await hashSecret(`${this.today(now).salt}|link|${address}`);
    const which = await hashSecret(`${this.today(now).salt}|device|${device}`);
    // No `await` below: the object runs one call at a time, so reading and counting cannot interleave.
    const sql = this.ctx.storage.sql;
    const day = this.today(now);
    const caps = readCaps(this.env);
    if (this.isFull(day)) return { ok: false, why: "rows" };
    const before = sql.exec<{ at: number; free: number }>("SELECT at, free FROM takers WHERE who = ?", which).toArray()[0];
    if (before !== undefined && now - before.at < RELINK_WINDOW_MS && before.free < RELINK_FREE_MAX) {
      const again = this.write("UPDATE takers SET free = free + 1 WHERE who = ?", which);
      sql.exec("UPDATE tally SET rows = rows + ? WHERE day = ?", LINK_ROWS + again + 1, day.day);
      return { ok: true, links: day.links };
    }
    if (day.links >= caps.linksPerDay) return { ok: false, why: "links" };
    const taken = sql.exec<{ n: number }>("SELECT n FROM takers WHERE who = ?", who).toArray()[0]?.n ?? 0;
    if (taken >= caps.linksPerAddress) return { ok: false, why: "address" };
    const counted =
      this.write("INSERT INTO takers (who, n) VALUES (?, 1) ON CONFLICT (who) DO UPDATE SET n = n + 1", who) +
      this.write("INSERT INTO takers (who, n, at, free) VALUES (?, 1, ?, 0) ON CONFLICT (who) DO UPDATE SET n = n + 1, at = excluded.at, free = 0", which, now);
    sql.exec("UPDATE tally SET links = links + 1, rows = rows + ? WHERE day = ?", LINK_ROWS + counted + 1, day.day);
    return { ok: true, links: day.links + 1 };
  }

  /**
   * Takes one of the day's quizzes kept for closed apps — of everyone's (`INBOX_PER_DAY`) and of this device's own
   * share (`INBOX_PER_DEVICE`: one device cannot use up the day for all) — and counts the rows the device writes for
   * it ({@link INBOX_ROWS}). Both counts are rows of `takers`, cleared with the day: everyone's under a name no hash
   * has, the device's under its SHA-256 with the day's salt. The device asks only for a quiz it is about to keep, one
   * at a time, and gives back what it could not keep after all ({@link Desk.returnInbox}).
   * @param device - the SHA-256 of the device key
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns "ok", or what is used up: the day's rows, the day's quizzes, or this device's quizzes of the day
   */
  async takeInbox(device: string, now: number): Promise<"ok" | "rows" | "day" | "device"> {
    const which = await this.inboxTaker(device, now);
    // No `await` below: the object runs one call at a time, so reading and counting cannot interleave.
    const day = this.today(now);
    if (this.isFull(day)) return "rows";
    const caps = readCaps(this.env);
    const taken = (who: string): number => this.ctx.storage.sql.exec<{ n: number }>("SELECT n FROM takers WHERE who = ?", who).toArray()[0]?.n ?? 0;
    if (taken(which) >= caps.inboxPerDevice) return "device";
    if (taken(INBOX_TAKER) >= caps.inboxPerDay) return "day";
    const count = "INSERT INTO takers (who, n) VALUES (?, 1) ON CONFLICT (who) DO UPDATE SET n = n + 1";
    this.charge(day.day, INBOX_ROWS + this.write(count, INBOX_TAKER) + this.write(count, which));
    return "ok";
  }

  /**
   * Takes back a quiz that was counted and not kept after all (its sign-in or its key ended while the device asked).
   * @param device - the SHA-256 of the device key
   * @param day - the UTC day it was counted on; another day's is nothing to give back
   * @param now - milliseconds since the epoch; the caller's clock
   */
  async returnInbox(device: string, day: string, now: number): Promise<void> {
    if (utcDay(now) !== day) return;
    const which = await this.inboxTaker(device, now);
    const back = "UPDATE takers SET n = n - 1 WHERE who = ? AND n > 0";
    const written = this.write(back, INBOX_TAKER) + this.write(back, which);
    if (written > 0) this.charge(this.today(now).day, written);
  }

  /** The name a device's kept quizzes of the day are counted under: its SHA-256 with the day's salt. */
  private inboxTaker(device: string, now: number): Promise<string> {
    return hashSecret(`${this.today(now).salt}|inbox|${device}`);
  }

  /**
   * Hands a device a block of the day's calls and of the day's waiting time, as much as is left of `CALLS_PER_DAY` and
   * `WAIT_SECONDS_PER_DAY`. The waiting time is charged here, before a call waits: what a device does not use it gives
   * back ({@link Desk.returnWait}).
   * @param wantCalls - how many calls the device asks for; 0 when it needs waiting time only
   * @param wantWait - how many milliseconds of waiting it asks for
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns what it may use: as asked, less, or nothing when the day's calls, waiting time or rows are used up
   */
  takeCalls(wantCalls: number, wantWait: number, now: number): Leased {
    const day = this.today(now);
    const caps = readCaps(this.env);
    const calls = Math.max(0, Math.min(wantCalls, caps.callsPerDay - day.calls));
    const wait = Math.max(0, Math.min(wantWait, caps.waitMsPerDay - day.wait));
    if ((calls <= 0 && wait <= 0) || this.isFull(day)) return { calls: 0, wait: 0 };
    this.ctx.storage.sql.exec("UPDATE tally SET calls = calls + ?, wait = wait + ?, rows = rows + ? WHERE day = ?", calls, wait, LEASE_ROWS, day.day);
    return { calls, wait };
  }

  /**
   * Takes back waiting time a device was handed and did not use (its app went, or it was forgotten).
   * @param wait - milliseconds
   * @param day - the UTC day they were handed out on; another day's are nothing to give back
   * @param now - milliseconds since the epoch; the caller's clock
   */
  returnWait(wait: number, day: string, now: number): void {
    const today = this.today(now);
    if (today.day !== day || !(wait > 0)) return;
    this.ctx.storage.sql.exec("UPDATE tally SET wait = max(0, wait - ?), rows = rows + ? WHERE day = ?", Math.floor(wait), LEASE_ROWS, today.day);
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
    // Two statements, each by its own index: an `OR` of the two could read the whole table.
    const gone = this.write("DELETE FROM codes WHERE device = ?", device) + this.write("DELETE FROM codes WHERE until <= ?", now);
    this.charge(day.day, gone + this.write("INSERT OR REPLACE INTO codes (hash, device, until) VALUES (?, ?, ?)", codeHash, device, until));
    return true;
  }

  /**
   * Looks at a typed code: a right one is used up and names its device; a wrong one is counted against the address.
   * @param codeHash - the SHA-256 of what was typed
   * @param address - the connecting address as the rate limits key it; hashed here with the day's salt, never stored
   * @param now - milliseconds since the epoch; the caller's clock
   * @param clientId - the client that signs in with the code: a registration that led to a sign-in is kept on ({@link UNUSED_CLIENT_SECONDS})
   */
  async redeemCode(codeHash: string, address: string, now: number, clientId = ""): Promise<Redeemed> {
    const who = await hashSecret(`${this.today(now).salt}|${address}`);
    // No `await` below: the object runs one call at a time, so reading and counting cannot interleave.
    const sql = this.ctx.storage.sql;
    const day = this.today(now);
    const caps = readCaps(this.env);
    const limit = caps.codeTries;
    // A sign-in writes its records: with the day's rows used up none can be kept, and a guess could not be counted.
    if (this.isFull(day)) return { kind: "full" };
    // Everyone's wrong codes of the day: past them no code is looked at until the day turns (00:00 UTC).
    if (day.wrong >= caps.wrongCodesPerDay) return { kind: "wait", seconds: Math.ceil((DAY_MS - (now % DAY_MS)) / MS) };
    const tried = sql.exec<{ start: number; n: number }>("SELECT start, n FROM tries WHERE who = ?", who).toArray()[0];
    const counted = tried !== undefined && now - tried.start < CODE_TRIES_WINDOW_MS && now >= tried.start ? tried : null;
    if (counted !== null && counted.n >= limit) return { kind: "wait", seconds: Math.ceil((counted.start + CODE_TRIES_WINDOW_MS - now) / MS) };
    const code = sql.exec<{ device: string; until: number }>("SELECT device, until FROM codes WHERE hash = ?", codeHash).toArray()[0];
    if (code !== undefined && now < code.until) {
      // With the code go the rows its sign-in will write in the device's own object. The client's registration, when
      // it has one that was not used yet, now lasts as long as the sign-in library stamped it to.
      const kept = this.write("UPDATE kv SET expires = json_extract(value, '$.registrationExpiresAt') WHERE key = ? AND expires IS NOT NULL AND json_extract(value, '$.registrationExpiresAt') > expires", `${CLIENT_PREFIX}${clientId}`);
      this.charge(day.day, this.write("DELETE FROM codes WHERE hash = ?", codeHash) + SIGN_IN_ROWS + kept);
      return { kind: "ok", device: code.device };
    }
    const n = (counted?.n ?? 0) + 1;
    const gone = this.write("DELETE FROM tries WHERE start <= ?", now - CODE_TRIES_WINDOW_MS);
    const written = gone + this.write("INSERT OR REPLACE INTO tries (who, start, n) VALUES (?, ?, ?)", who, counted?.start ?? now, n);
    sql.exec("UPDATE tally SET wrong = wrong + 1, rows = rows + ? WHERE day = ?", written + 1, day.day);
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
    const sql = this.ctx.storage.sql;
    // A client that registers itself is a new record under `client:`; a renewal writes over the one that is there.
    const isRegistration = key.startsWith(CLIENT_PREFIX) && sql.exec("SELECT 1 FROM kv WHERE key = ?", key).toArray().length === 0;
    if (isRegistration && day.registrations >= readCaps(this.env).registrationsPerDay) return false;
    // By the index on `expires`: the few oldest ends are read, never the table.
    const gone = this.write("DELETE FROM kv WHERE key IN (SELECT key FROM kv WHERE expires IS NOT NULL AND expires <= ? ORDER BY expires LIMIT ?)", Math.floor(now / MS), SWEEP);
    const written = gone + this.write("INSERT OR REPLACE INTO kv (key, value, expires, meta) VALUES (?, ?, ?, ?)", key, value, key.startsWith(CLIENT_PREFIX) ? this.clientEnd(key, expires, isRegistration, now) : expires, meta);
    sql.exec("UPDATE tally SET registrations = registrations + ?, rows = rows + ? WHERE day = ?", isRegistration ? 1 : 0, written + 1, day.day);
    return true;
  }

  /**
   * When a client's registration ends. A new one ends after {@link UNUSED_CLIENT_SECONDS} unless the library asks for
   * less: nobody has signed in with it. One written again keeps that short end until a sign-in was made with it
   * ({@link Desk.redeemCode} sets the end the library stamped into the record); from then on the library's end holds.
   */
  private clientEnd(key: string, expires: number | null, isRegistration: boolean, now: number): number | null {
    const at = Math.floor(now / MS);
    const soon = expires === null ? at + UNUSED_CLIENT_SECONDS : Math.min(expires, at + UNUSED_CLIENT_SECONDS);
    if (isRegistration) return soon;
    const kept = this.ctx.storage.sql.exec<{ expires: number | null; stamped: number | null }>("SELECT expires, json_extract(value, '$.registrationExpiresAt') AS stamped FROM kv WHERE key = ?", key).toArray()[0];
    if (kept === undefined || kept.expires === null || typeof kept.stamped !== "number" || kept.expires >= kept.stamped) return expires;
    // Not used yet: its short end stays (one whose time was up and is written anew starts its day again).
    return kept.expires > at ? Math.min(kept.expires, expires ?? kept.expires) : soon;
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
    // A range of the primary key: what is read is the page, not the table. `after` is a key of the page before.
    const from = after !== null && after >= prefix ? after : prefix;
    const rows = this.ctx.storage.sql
      .exec<{ key: string; expires: number | null; meta: string | null }>(
        `SELECT key, expires, meta FROM kv WHERE key ${from === after ? ">" : ">="} ? AND (? = '' OR key < ?) AND (expires IS NULL OR expires > ?) ORDER BY key LIMIT ?`,
        from, prefix, `${prefix}${LAST}`, Math.floor(now / MS), limit + 1,
      )
      .toArray();
    const keys = rows.slice(0, limit).map((row): KvKey => ({ name: row.key, expires: row.expires, meta: row.meta }));
    return { keys, cursor: rows.length > limit ? (keys.at(-1)?.name ?? null) : null };
  }
}
