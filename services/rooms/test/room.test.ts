// The `Room`'s claim, as `POST /rooms` uses it (ON-03a; docs/online/ARCHITECTURE.md §5): claiming a PIN, refusing a live one, wiping an expired
// one (the second way to delete), and the alarm that deletes everything.
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import type { RoomClaim } from "../src/room-object.ts";

// Real time: an alarm set in the past would run at once and race the test.
const NOW = Date.now();
const HOUR = 60 * 60 * 1000;

function claimOf(keyHash: string, until: number): RoomClaim {
  return { v: 1, lang: "en", keyHash, until };
}

async function tables(pin: string): Promise<unknown[]> {
  return runInDurableObject(env.ROOMS.getByName(pin), (_room, state) =>
    state.storage.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\'").toArray(),
  );
}

describe("Room.claim", () => {
  it("a free PIN is claimed once; while the room lives, a second claim is refused", async () => {
    const room = env.ROOMS.getByName("100001");
    expect(await room.claim(claimOf("first", NOW + 10 * HOUR), NOW)).toBe(true);
    expect(await room.claim(claimOf("second", NOW + 11 * HOUR), NOW + 9 * HOUR)).toBe(false);
    const row = await runInDurableObject(room, (_room, state) => state.storage.sql.exec("SELECT key_hash FROM room").one());
    expect(row["key_hash"]).toBe("first");
  });

  it("a room past its end is wiped and the PIN claimed anew", async () => {
    const room = env.ROOMS.getByName("100002");
    await room.claim(claimOf("old", NOW + HOUR), NOW);
    expect(await room.claim(claimOf("new", NOW + 3 * HOUR), NOW + HOUR)).toBe(true);
    const rows = await runInDurableObject(room, (_room, state) => state.storage.sql.exec("SELECT key_hash, until FROM room").toArray());
    expect(rows).toEqual([{ key_hash: "new", until: NOW + 3 * HOUR }]);
  });

  it("the alarm is set to the room's end and deletes everything when it runs", async () => {
    const room = env.ROOMS.getByName("100003");
    await room.claim(claimOf("hash", NOW + HOUR), NOW);
    expect(await runInDurableObject(room, (_room, state) => state.storage.getAlarm())).toBe(NOW + HOUR);
    // The room's clock at its end: the alarm hands the machine an `alarm` event, which wipes only once `until` has
    // come (an early one is set again, ON-02c), and `runDurableObjectAlarm` runs it now, not at its time.
    vi.spyOn(Date, "now").mockReturnValue(NOW + HOUR);
    expect(await runDurableObjectAlarm(room)).toBe(true);
    expect(await tables("100003")).toEqual([]);
    expect(await runInDurableObject(room, (_room, state) => state.storage.getAlarm())).toBeNull();
    expect(await room.claim(claimOf("again", NOW + 2 * HOUR), NOW)).toBe(true);
  });
});
