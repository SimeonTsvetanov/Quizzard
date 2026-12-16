// The daily cap (SPEC O9; docs/online/ARCHITECTURE.md §5 "Daily cap"): the test project sets ROOMS_PER_DAY to 3; past it
// `POST /rooms` says `503 { error: "full" }`, and the next UTC day starts again. The clock is handed to the gate.
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { GATE_NAME, type Gate, utcDay } from "../src/gate.ts";
import { postRoom, resetGate } from "./support.ts";

const DAY = 24 * 60 * 60 * 1000;
/** 2026-12-15 23:59:59.999 UTC: the last moment of a day. */
const LATE = Date.UTC(2026, 11, 15, 23, 59, 59, 999);

function gate(): DurableObjectStub<Gate> {
  return env.GATE.getByName(GATE_NAME);
}

beforeEach(resetGate);

describe("the cap through POST /rooms", () => {
  it("the 4th room of the day → 503 { error: full }; the first three open", async () => {
    const statuses: number[] = [];
    for (let room = 0; room < 3; room += 1) statuses.push((await postRoom()).status);
    expect(statuses).toEqual([201, 201, 201]);
    const fourth = await postRoom();
    expect(fourth.status).toBe(503);
    expect(await fourth.json()).toEqual({ error: "full" });
  });

  it("a refused body does not spend the cap", async () => {
    for (let tries = 0; tries < 4; tries += 1) expect((await postRoom({}, "{}")).status).toBe(400);
    expect((await postRoom()).status).toBe(201);
  });
});

describe("the cap per address (2 in the test project)", () => {
  it("the 3rd room of one address → 503 full, while another address still opens", async () => {
    const address = "203.0.113.7";
    expect([(await postRoom({ address })).status, (await postRoom({ address })).status]).toEqual([201, 201]);
    const third = await postRoom({ address });
    expect(third.status).toBe(503);
    expect(await third.json()).toEqual({ error: "full" });
    expect((await postRoom()).status).toBe(201);
  });

  it("a refused address spends nothing of the day, and the next day it opens again", async () => {
    const opener = { address: "203.0.113.8", limit: 1 };
    expect(await gate().take(5, LATE, opener)).toEqual({ ok: true, rooms: 1 });
    expect(await gate().take(5, LATE, opener)).toEqual({ ok: false, rooms: 1, isAddressFull: true });
    expect(await gate().take(5, LATE, { ...opener, address: "203.0.113.9" })).toEqual({ ok: true, rooms: 2 });
    expect(await gate().take(5, LATE + 1, opener)).toEqual({ ok: true, rooms: 1 });
  });

  it("two calls at once of one address do not both take its last room", async () => {
    const opener = { address: "203.0.113.10", limit: 1 };
    const answers = await Promise.all([gate().take(5, LATE, opener), gate().take(5, LATE, opener)]);
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
  });

  it("keeps no address: a salted hash, another one each day, the old day's gone", async () => {
    const opener = { address: "203.0.113.11", limit: 3 };
    const kept = (): Promise<string[]> => runInDurableObject(gate(), (_gate, state) => state.storage.sql.exec<{ who: string }>("SELECT who FROM openers").toArray().map(({ who }) => who));
    await gate().take(5, LATE, opener);
    const [first] = await kept();
    expect(first).not.toContain("203.0.113");
    await gate().take(5, LATE + 1, opener);
    const next = await kept();
    expect(next).toHaveLength(1);
    expect(next[0]).not.toBe(first);
    const salts = await runInDurableObject(gate(), (_gate, state) => state.storage.sql.exec("SELECT day FROM salts").toArray());
    expect(salts).toEqual([{ day: "2026-12-16" }]);
  });
});

describe("Gate.take", () => {
  it("counts up to the limit, then says full without counting", async () => {
    expect(await gate().take(2, LATE)).toEqual({ ok: true, rooms: 1 });
    expect(await gate().take(2, LATE)).toEqual({ ok: true, rooms: 2 });
    expect(await gate().take(2, LATE)).toEqual({ ok: false, rooms: 2 });
    expect(await gate().take(2, LATE)).toEqual({ ok: false, rooms: 2 });
  });

  it("the next UTC day frees it, one millisecond after midnight", async () => {
    await gate().take(1, LATE);
    expect(await gate().take(1, LATE)).toEqual({ ok: false, rooms: 1 });
    expect(await gate().take(1, LATE + 1)).toEqual({ ok: true, rooms: 1 });
  });

  it("old days are deleted: one row is left", async () => {
    await gate().take(5, LATE - DAY);
    await gate().take(5, LATE);
    await gate().take(5, LATE + DAY);
    const days = await runInDurableObject(gate(), (_gate, state) => state.storage.sql.exec("SELECT day, rooms FROM days").toArray());
    expect(days).toEqual([{ day: "2026-12-16", rooms: 1 }]);
  });

  it("a limit of 0 opens nothing", async () => {
    expect(await gate().take(0, LATE)).toEqual({ ok: false, rooms: 0 });
  });

  it("the day is UTC", () => {
    expect(utcDay(LATE)).toBe("2026-12-15");
    expect(utcDay(LATE + 1)).toBe("2026-12-16");
  });
});
