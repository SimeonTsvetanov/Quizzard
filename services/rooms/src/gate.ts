// The daily cap on new rooms (SPEC O9; docs/online/ARCHITECTURE.md §5 "Daily cap"): one Durable Object named "gate"
// counts the rooms opened per UTC day — the day the free allowance resets — and says "full" past the limit. Used by the
// Worker's `POST /rooms` before a room is touched. The clock is an argument, so tests can turn the day.
import { DurableObject } from "cloudflare:workers";

/** The name of the one `Gate` object every Worker asks. */
export const GATE_NAME = "gate";

/** What the gate says: whether one more room may open, and how many rooms today counts with it. */
export interface GateAnswer {
  readonly ok: boolean;
  readonly rooms: number;
}

/**
 * Returns the UTC day of a moment as `YYYY-MM-DD`.
 * @param now - milliseconds since the epoch
 */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** The Durable Object that keeps the count of rooms per UTC day in its table `days`. */
export class Gate extends DurableObject<Env> {
  /**
   * Counts one more room for the day of `now`, unless the day already has `limit` rooms; days before it are deleted.
   * @param limit - rooms allowed a day (`ROOMS_PER_DAY`)
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns `ok` and the day's count including this room, or not `ok` and the count as it stands
   */
  take(limit: number, now: number): GateAnswer {
    const sql = this.ctx.storage.sql;
    const day = utcDay(now);
    // No `await` below: the object runs one call at a time, so reading and counting cannot interleave.
    sql.exec("CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, rooms INTEGER NOT NULL)");
    sql.exec("DELETE FROM days WHERE day < ?", day);
    const row = sql.exec<{ rooms: number }>("SELECT rooms FROM days WHERE day = ?", day).toArray()[0];
    const rooms = row?.rooms ?? 0;
    if (rooms >= limit) return { ok: false, rooms };
    sql.exec("INSERT INTO days (day, rooms) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET rooms = rooms + 1", day);
    return { ok: true, rooms: rooms + 1 };
  }
}
