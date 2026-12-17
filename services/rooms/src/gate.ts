// The daily caps on new rooms (SPEC O9; docs/online/ARCHITECTURE.md §5 "Daily cap"): one Durable Object named "gate"
// counts the rooms opened per UTC day — the day the free allowance resets — and how many of them one connecting address
// opened, and says no past either limit. An address is never kept: only its SHA-256 with a random salt of that day, and
// the day's salt and counts are deleted at the first room of a later day. Used by the Worker's `POST /rooms` before a
// room is touched. The clock is an argument, so tests can turn the day.
import { DurableObject } from "cloudflare:workers";
import { hashSecret, newSecret } from "./secret.ts";

/** The name of the one `Gate` object every Worker asks. */
export const GATE_NAME = "gate";

/** What the gate says: whether one more room may open, and how many rooms today counts with it. */
export interface GateAnswer {
  readonly ok: boolean;
  readonly rooms: number;
  /** Set when this address alone has used up its rooms for the day. */
  readonly isAddressFull?: true;
}

/** Who opens the room, for the cap per address. */
export interface Opener {
  /** The connecting address as the rate limits key it (`rateKeyOf`); hashed here, never stored. */
  readonly address: string;
  /** Rooms one address may open a day (`ROOMS_PER_ADDRESS`); `Infinity` = no cap. */
  readonly limit: number;
}

/**
 * Returns the UTC day of a moment as `YYYY-MM-DD`.
 * @param now - milliseconds since the epoch
 */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** The Durable Object that keeps the count of rooms per UTC day (`days`) and per opener of that day (`openers`). */
export class Gate extends DurableObject<Env> {
  /** The day's salt, made at its first room; the days before it are deleted with everything that was counted in them. */
  private saltOf(day: string): string {
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, rooms INTEGER NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS openers (day TEXT NOT NULL, who TEXT NOT NULL, rooms INTEGER NOT NULL, PRIMARY KEY (day, who)) WITHOUT ROWID");
    for (const table of ["days", "salts", "openers"]) sql.exec(`DELETE FROM ${table} WHERE day < ?`, day);
    const kept = sql.exec<{ salt: string }>("SELECT salt FROM salts WHERE day = ?", day).toArray()[0];
    if (kept !== undefined) return kept.salt;
    const salt = newSecret();
    sql.exec("INSERT INTO salts (day, salt) VALUES (?, ?)", day, salt);
    return salt;
  }

  /**
   * Counts one more room for the day of `now`, unless the day already has `limit` rooms or the opener has used up its
   * own; nothing is counted then.
   * @param limit - rooms allowed a day (`ROOMS_PER_DAY`); `Infinity` = no cap (caps.ts "off"): the day is still counted
   * @param now - milliseconds since the epoch; the caller's clock
   * @param opener - who opens it; left out = only the day's cap (a Worker of the version before, during a deploy)
   * @returns `ok` and the day's count including this room, or not `ok` and the count as it stands
   */
  async take(limit: number, now: number, opener?: Opener): Promise<GateAnswer> {
    const sql = this.ctx.storage.sql;
    const day = utcDay(now);
    const who = opener === undefined ? null : await hashSecret(`${this.saltOf(day)}|${opener.address}`);
    if (who === null) this.saltOf(day);
    // No `await` below: the object runs one call at a time, so reading and counting cannot interleave.
    const rooms = sql.exec<{ rooms: number }>("SELECT rooms FROM days WHERE day = ?", day).toArray()[0]?.rooms ?? 0;
    if (rooms >= limit) return { ok: false, rooms };
    if (opener !== undefined && who !== null) {
      const own = sql.exec<{ rooms: number }>("SELECT rooms FROM openers WHERE day = ? AND who = ?", day, who).toArray()[0]?.rooms ?? 0;
      if (own >= opener.limit) return { ok: false, rooms, isAddressFull: true };
      sql.exec("INSERT INTO openers (day, who, rooms) VALUES (?, ?, 1) ON CONFLICT (day, who) DO UPDATE SET rooms = rooms + 1", day, who);
    }
    sql.exec("INSERT INTO days (day, rooms) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET rooms = rooms + 1", day);
    return { ok: true, rooms: rooms + 1 };
  }
}
