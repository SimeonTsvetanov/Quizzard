// The room's row budget in the real `Room` (online-core room-budget.ts; STACK contradiction 1): a host's `show` flood,
// a rename flood, `edit` spam and a join-and-leave loop each write no more than the room may — the flood ends the room
// cleanly (phones `bye ended`, the host `bye expired`, the tables gone, one `room-over-budget` line) — and the count the
// room keeps in its own rows survives an eviction.
import { ROOM_JOINS_MAX, ROOM_ROWS_MAX, SEAT_RENAMES_MAX } from "@simeonts/quizzard-quiz-online-core";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomRows } from "../src/room-object.ts";
import { type Host, hostIn, joinTeam, openRoom, question, roomStub, tablesOf, useClock } from "./room-flow.ts";
import { Client } from "./socket.ts";
import { resetGate } from "./support.ts";

/** Rows SQLite reports for creating the room's two tables, which online-core does not count (scripts/play-game.ts). */
const TABLE_ROWS = 4;

/** Every row this instance of the room wrote. */
async function rowsOf(pin: string): Promise<number> {
  const rows: RoomRows = await runInDurableObject(roomStub(pin), (room) => room.rows);
  return rows.sql + rows.alarms + rows.deleted;
}

/** The room's own count, as its tables hold it: the room row's and every seat row's. */
async function countOf(pin: string): Promise<number> {
  const tables = await tablesOf(pin);
  const counts = [...(tables["room"] ?? []), ...(tables["seats"] ?? [])].map((row) => Number(row["written"]));
  return counts.reduce((sum, count) => sum + count, 0);
}

/** Sends a host move and waits for its `ack`, or for the room's `bye`; returns which. */
async function move(host: Host, intent: Parameters<Host["send"]>[0]): Promise<"ack" | "bye"> {
  const n = host.send(intent);
  const said = await host.host.next((message) => (message.t === "ack" && message.n === n) || message.t === "bye");
  return said.t === "ack" ? "ack" : "bye";
}

beforeEach(resetGate);

describe("a room's rows", () => {
  it("a host's `show` flood inside its frame allowance ends the room within ROOM_ROWS_MAX, and says so once", async () => {
    const clock = useClock();
    const log = vi.spyOn(console, "log");
    const opened = await openRoom();
    const host = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    let shows = 0;
    for (let said: "ack" | "bye" = "ack"; said === "ack"; shows += 1) {
      clock.now += 200;
      said = await move(host, { t: "show", show: { at: "question", q: question(1 + (shows % 2)), clock: null } });
    }
    expect(await lions.phone.nextOf("bye")).toEqual({ t: "bye", why: "ended" });
    expect(host.host.got.at(-1)).toEqual({ t: "bye", why: "expired" });
    expect(await tablesOf(opened.pin)).toEqual({});
    expect(await rowsOf(opened.pin)).toBeLessThanOrEqual(ROOM_ROWS_MAX + TABLE_ROWS);
    expect(shows).toBeGreaterThan(ROOM_ROWS_MAX - 20);
    const lines = log.mock.calls.map(([line]) => String(line)).filter((line) => line.includes("room-over-budget"));
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "{}")).toEqual({ event: "room-over-budget", rows: expect.any(Number) as number, seats: 1 });
  });

  it(`a rename flood (\`edit\` with two names) writes ${String(SEAT_RENAMES_MAX)} rows; an edit that changes nothing writes none`, async () => {
    const clock = useClock();
    const opened = await openRoom();
    await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    const before = await rowsOf(opened.pin);
    for (let edit = 0; edit < 40; edit += 1) {
      clock.now += 1_000;
      lions.phone.send({ t: "edit", name: edit % 4 < 2 ? "Lions" : "Bears", hero: "banana-nerd" });
      await lions.phone.nextOf("picture");
    }
    expect((await rowsOf(opened.pin)) - before).toBe(SEAT_RENAMES_MAX);
    expect(lions.phone.closed).toBeNull();
  });

  it(`a join-and-leave loop in the lobby keeps one seat row and stops at ${String(ROOM_JOINS_MAX)} joins`, async () => {
    useClock();
    const opened = await openRoom();
    await hostIn(opened);
    let joins = 0;
    for (;;) {
      const phone = await Client.open(opened.pin, "phone");
      phone.send({ t: "join", name: "Loop", hero: "banana-nerd" });
      const said = await phone.next((message) => message.t === "joined" || message.t === "bye");
      if (said.t === "bye") {
        expect(said).toEqual({ t: "bye", why: "busy" });
        break;
      }
      joins += 1;
      phone.send({ t: "leave" });
      await phone.whenClosed();
    }
    expect(joins).toBe(ROOM_JOINS_MAX);
    expect((await tablesOf(opened.pin))["seats"]).toHaveLength(1);
    expect(await rowsOf(opened.pin)).toBeLessThanOrEqual(TABLE_ROWS + 2 + 2 * ROOM_JOINS_MAX);
  });

  it("the room's own count is the rows it wrote, and an evicted room goes on counting from its tables", async () => {
    useClock();
    const opened = await openRoom();
    const host = await hostIn(opened);
    await joinTeam(opened.pin, "Lions", "banana-nerd");
    await move(host, { t: "show", show: { at: "question", q: question(1), clock: null } });
    await move(host, { t: "lock", q: question(1).id });
    const written = (await rowsOf(opened.pin)) - TABLE_ROWS;
    expect(await countOf(opened.pin)).toBe(written);
    await evictDurableObject(roomStub(opened.pin));
    await move(host, { t: "show", show: { at: "wait" } });
    expect(await rowsOf(opened.pin)).toBe(1);
    expect(await countOf(opened.pin)).toBe(written + 1);
  });
});
