// The Durable Object `Room`, one per PIN (docs/online/ARCHITECTURE.md §5) — for now (ON-03a) only what `POST /rooms`
// needs: whether its PIN is free, and claiming it with the host key's hash and the time the room ends. Sockets, seats,
// `roomStep` and the hibernation handlers are ON-03b; until then the socket route answers 501 from here.
import type { Lang } from "@simeonts/quizzard-quiz-online-core";
import { DurableObject } from "cloudflare:workers";

/** What a new room is opened with. */
export interface RoomClaim {
  /** The protocol version the host spoke. */
  readonly v: number;
  readonly lang: Lang;
  /** SHA-256 of the host key, base64url; the key itself never reaches the room. */
  readonly keyHash: string;
  /** When the room is gone whatever its state, in milliseconds since the epoch (SPEC O7). */
  readonly until: number;
}

const SCHEMA =
  "CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), v INTEGER NOT NULL, key_hash TEXT NOT NULL, created INTEGER NOT NULL, until INTEGER NOT NULL, lang TEXT NOT NULL)";

/** The Durable Object behind one PIN. */
export class Room extends DurableObject<Env> {
  /**
   * Opens the room for a host when its PIN is free: never used, or used by a room whose time has passed (that one is
   * wiped first — the second way to delete, ARCHITECTURE §5). Sets the alarm that deletes the room at `until`.
   * @param claim - the new room's version, language, key hash and end
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns `true` when the room is now this host's; `false` when a live room holds the PIN
   */
  async claim(claim: RoomClaim, now: number): Promise<boolean> {
    const sql = this.ctx.storage.sql;
    sql.exec(SCHEMA);
    const held = sql.exec<{ until: number }>("SELECT until FROM room").toArray()[0];
    if (held !== undefined && held.until > now) return false;
    if (held !== undefined) {
      await this.ctx.storage.deleteAll();
      sql.exec(SCHEMA);
    }
    sql.exec("INSERT INTO room (id, v, key_hash, created, until, lang) VALUES (1, ?, ?, ?, ?, ?)", claim.v, claim.keyHash, now, claim.until, claim.lang);
    await this.ctx.storage.setAlarm(claim.until);
    return true;
  }

  /** Deletes everything the room holds when its time is up (from compatibility date 2026-02-24 also its alarm). */
  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  /** Answers the socket route until ON-03b writes the room: 501, nothing opened. */
  override fetch(): Response {
    return Response.json({ error: "not-yet" }, { status: 501 });
  }
}
