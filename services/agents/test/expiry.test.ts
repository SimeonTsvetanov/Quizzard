// What ends by itself (storage limitation): an allowed sign-in whose grant has ended leaves its device's list; a device
// nobody uses any more is deleted by its own alarm, without "Disconnect"; a grant lives 180 days from its last refresh (30 until 2026-12-23);
// and the desk clears an ended day, used codes' leftovers and expired sign-in records by its own alarm.
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { DESK_NAME } from "../src/desk.ts";
import { DEVICE_IDLE_DAYS } from "../src/idle.ts";
import { REFRESH_IDLE_SECONDS, SIGN_IN_MAX_SECONDS } from "../src/oauth.ts";
import { hashSecret } from "../src/secret.ts";
import { App, type Tokens, callTool, codeFor, linked, mcp, newKey, openPage, postToken, register, resetDay, typeCode, useClock } from "./support.ts";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

beforeEach(resetDay);

function desk(): DurableObjectStub {
  return env.DESK.getByName(DESK_NAME);
}

async function deviceOf(key: string): Promise<DurableObjectStub> {
  return env.DEVICES.getByName(await hashSecret(key));
}

/** What a device's object keeps: its key-value names and whether an alarm is set. */
function keptBy(stub: DurableObjectStub): Promise<{ names: string[]; alarm: number | null }> {
  return runInDurableObject(stub, async (_device, state) => ({ names: [...state.storage.kv.list()].map(([name]) => name).sort(), alarm: await state.storage.getAlarm() }));
}

function count(table: string): Promise<number> {
  return runInDurableObject(desk(), (_desk, state) => state.storage.sql.exec<{ n: number }>(`SELECT count(*) AS n FROM ${table}`).one().n);
}

async function refreshed(tokens: Tokens, clientId: string): Promise<Response> {
  return postToken({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: clientId });
}

describe("a sign-in whose grant has ended", () => {
  it("is not in the list the app is told at its next hello", async () => {
    const clock = useClock();
    const { key, app, token } = await linked();
    app.close();
    await app.untilClosed();
    clock.now += DEVICE_IDLE_DAYS * DAY_MS - MINUTE_MS;
    const still = await App.open(key);
    expect((await still.nextOf("links")).links).toHaveLength(1);
    still.close();
    await still.untilClosed();
    // Thirty days after the code was changed for tokens, with no refresh since: the grant is over.
    clock.now += 2 * MINUTE_MS;
    const again = await App.open(key);
    expect((await again.nextOf("links")).links).toEqual([]);
    expect((await mcp(token, "tools/list")).status).toBe(401);
    again.close();
  });

  it("leaves the list of an app that stays open, by the alarm, and the app is told", async () => {
    const clock = useClock();
    const { key, app } = await linked();
    const stub = await deviceOf(key);
    // An alarm before the grant's end asks the desk nothing and changes nothing.
    clock.now += DAY_MS;
    await runDurableObjectAlarm(stub);
    expect((await keptBy(stub)).names).toContain("links");
    clock.now += DEVICE_IDLE_DAYS * DAY_MS;
    await runDurableObjectAlarm(stub);
    expect((await app.nextOf("links")).links).toEqual([]);
    const kept = await keptBy(stub);
    // The app is still connected: its record stays, and is looked at again within `DEVICE_IDLE_DAYS`.
    expect(kept.names).not.toContain("links");
    expect(kept.names).toContain("tools");
    expect(kept.alarm).toBeGreaterThan(clock.now);
    expect(kept.alarm).toBeLessThanOrEqual(clock.now + DEVICE_IDLE_DAYS * DAY_MS);
    app.close();
  });

  it("a revoked grant leaves the list the same way", async () => {
    const { key, app } = await linked();
    app.close();
    await app.untilClosed();
    const device = await hashSecret(key);
    await runInDurableObject(desk(), (_desk, state) => {
      state.storage.sql.exec("DELETE FROM kv WHERE key >= ? AND key < ?", `grant:${device}:`, `grant:${device}:\u{10FFFF}`);
    });
    const again = await App.open(key);
    expect((await again.nextOf("links")).links).toEqual([]);
    again.close();
  });
});

// Changed on purpose 2026-12-23: 30 days became 180 (Moni: a sign-in should last longer), so the days of this test moved
// with them — day 20 and day 45 were inside and outside 30 days from the sign-in; day 120 and day 270 are for 180.
describe("a grant lives 180 days from its last refresh", () => {
  it("is 180 days", () => {
    expect(REFRESH_IDLE_SECONDS).toBe(180 * 86_400);
    expect(DEVICE_IDLE_DAYS).toBe(180);
  });

  it("a sign-in refreshed on day 120 still refreshes on day 270, and ends 180 days after that", async () => {
    const clock = useClock();
    const { app, tokens } = await linked();
    clock.now += 120 * DAY_MS;
    const first = await refreshed(tokens, tokens.assistant.clientId);
    expect(first.status).toBe(200);
    const second = await first.json<Tokens>();
    clock.now += 150 * DAY_MS;
    const later = await refreshed(second, tokens.assistant.clientId);
    expect(later.status).toBe(200);
    const third = await later.json<Tokens>();
    expect((await callTool(third.access_token, "get_guide")).isError ?? false).toBe(false);
    clock.now += REFRESH_IDLE_SECONDS * 1_000 + MINUTE_MS;
    expect((await refreshed(third, tokens.assistant.clientId)).status).toBeGreaterThanOrEqual(400);
    app.close();
  });

  // The inbox's review of 2026-12-23 (S10): refreshing renewed a sign-in for ever. It now ends a year after the code
  // was typed, however often it was used.
  it("a sign-in that is refreshed again and again still ends 365 days after the code was typed", async () => {
    expect(SIGN_IN_MAX_SECONDS).toBe(365 * 86_400);
    const clock = useClock();
    const started = clock.now;
    const { key, app, tokens } = await linked();
    let held: Tokens = tokens;
    for (const day of [100, 200, 300]) {
      clock.now = started + day * DAY_MS;
      const answer = await refreshed(held, tokens.assistant.clientId);
      expect(answer.status).toBe(200);
      held = await answer.json<Tokens>();
    }
    // Day 300's refresh was given the 65 days that were left, not 180.
    const grantEnds = await runInDurableObject(desk(), (_desk, state) => state.storage.sql.exec<{ expires: number }>("SELECT max(expires) AS expires FROM kv WHERE key >= 'grant:' AND key < 'grant;'").one().expires);
    const signedAt = await runInDurableObject(await deviceOf(key), (_device, state) => Object.values(state.storage.kv.get<Record<string, { since: number }>>("links") ?? {})[0]?.since ?? 0);
    expect(grantEnds * 1_000 - signedAt).toBeLessThanOrEqual(365 * DAY_MS);
    expect(grantEnds * 1_000 - signedAt).toBeGreaterThan(364 * DAY_MS);
    expect((await callTool(held.access_token, "get_guide")).isError ?? false).toBe(false);
    clock.now = signedAt + 365 * DAY_MS + MINUTE_MS;
    expect((await refreshed(held, tokens.assistant.clientId)).status).toBeGreaterThanOrEqual(400);
    expect((await mcp(held.access_token, "tools/list")).status).toBe(401);
    app.close();
  });
});

describe("a device nobody uses any more", () => {
  it("always has an alarm set while it keeps anything", async () => {
    const clock = useClock();
    const key = newKey();
    const linkedAt = clock.now;
    const app = await App.open(key);
    const stub = await deviceOf(key);
    // The alarm that would have ended a socket without a hello has rung: the next one is for the record itself.
    clock.now += 11_000;
    await runDurableObjectAlarm(stub);
    const kept = await keptBy(stub);
    expect(kept.names).toEqual(["opened", "tools"]);
    expect(kept.alarm).toBe(linkedAt + DEVICE_IDLE_DAYS * DAY_MS);
    app.close();
  });

  it("is deleted by its own alarm `DEVICE_IDLE_DAYS` after its app last connected, never sooner", async () => {
    const clock = useClock();
    const key = newKey();
    const linkedAt = clock.now;
    const app = await App.open(key);
    app.close();
    await app.untilClosed();
    const stub = await deviceOf(key);
    clock.now += 11_000;
    await runDurableObjectAlarm(stub);
    clock.now = linkedAt + (DEVICE_IDLE_DAYS - 1) * DAY_MS;
    await runDurableObjectAlarm(stub);
    const before = await keptBy(stub);
    expect(before.names).toEqual(["opened", "tools"]);
    expect(before.alarm).toBe(linkedAt + DEVICE_IDLE_DAYS * DAY_MS);
    clock.now = linkedAt + DEVICE_IDLE_DAYS * DAY_MS;
    await runDurableObjectAlarm(stub);
    expect(await keptBy(stub)).toEqual({ names: [], alarm: null });
    // Gone for good: no alarm is left to wake it.
    expect(await runDurableObjectAlarm(stub)).toBe(false);
  });

  it("with an assistant signed in, is deleted when that sign-in's grant has ended — also after the object slept", async () => {
    const clock = useClock();
    const { key, app, token } = await linked();
    const signedAt = clock.now;
    expect((await callTool(token, "get_guide")).isError ?? false).toBe(false);
    app.close();
    await app.untilClosed();
    const stub = await deviceOf(key);
    await evictDurableObject(stub);
    clock.now = signedAt + 12 * DAY_MS;
    await runDurableObjectAlarm(stub);
    const before = await keptBy(stub);
    // The sign-in lives: the record stays, and the alarm waits for the grant's end.
    expect(before.names).toEqual(["calls", "device", "links", "opened", "tools"]);
    expect(before.alarm).toBeGreaterThan(signedAt + DEVICE_IDLE_DAYS * DAY_MS - MINUTE_MS);
    expect(before.alarm).toBeLessThanOrEqual(signedAt + DEVICE_IDLE_DAYS * DAY_MS + MINUTE_MS);
    await evictDurableObject(stub);
    clock.now = before.alarm ?? 0;
    await runDurableObjectAlarm(stub);
    expect(await keptBy(stub)).toEqual({ names: [], alarm: null });
    expect((await mcp(token, "tools/list")).status).toBe(401);
  });

  it("is not deleted while its app is connected, however long", async () => {
    const clock = useClock();
    const key = newKey();
    const app = await App.open(key);
    const stub = await deviceOf(key);
    clock.now += 3 * DEVICE_IDLE_DAYS * DAY_MS;
    await runDurableObjectAlarm(stub);
    const kept = await keptBy(stub);
    expect(kept.names).toEqual(["opened", "tools"]);
    expect(kept.alarm).toBe(clock.now + DEVICE_IDLE_DAYS * DAY_MS);
    app.close();
  });
});

describe("the desk clears what is over by its own alarm", () => {
  it("the ended day's counts, address hashes and wrong tries, and codes whose time is up — with nobody coming back", async () => {
    const clock = useClock();
    const key = newKey();
    (await App.open(key)).close();
    await codeFor(key);
    const assistant = await register();
    await typeCode(await openPage(assistant), assistant, "AAAAAAAA");
    expect(await count("takers")).toBe(2);
    expect(await count("tries")).toBe(1);
    expect(await count("codes")).toBe(1);
    const midnight = (Math.floor(clock.now / DAY_MS) + 1) * DAY_MS;
    const alarm = await runInDurableObject(desk(), (_desk, state) => state.storage.getAlarm());
    expect(alarm).toBeGreaterThanOrEqual(midnight);
    expect(alarm).toBeLessThan(midnight + MINUTE_MS);

    clock.now = alarm ?? 0;
    expect(await runDurableObjectAlarm(desk())).toBe(true);
    expect(await count("takers")).toBe(0);
    expect(await count("tries")).toBe(0);
    expect(await count("codes")).toBe(0);
    // The day it ran on has the count of what it deleted; the ended day's totals are gone.
    const days = await runInDurableObject(desk(), (_desk, state) => state.storage.sql.exec<{ day: string; rows: number }>("SELECT day, rows FROM tally").toArray());
    expect(days).toEqual([{ day: new Date(clock.now).toISOString().slice(0, 10), rows: expect.any(Number) as number }]);
    expect(days[0]?.rows).toBeGreaterThanOrEqual(5);

    // The next day the registration nobody signed in with is a day old and goes (changed on purpose 2026-12-23, the
    // legal review: it was kept 180 days) — counted on the day the alarm deletes it.
    clock.now += DAY_MS;
    expect(await runDurableObjectAlarm(desk())).toBe(true);
    expect(await runInDurableObject(desk(), (_desk, state) => state.storage.sql.exec("SELECT 1 FROM kv WHERE key = ?", `client:${assistant.clientId}`).toArray().length)).toBe(0);
    // A day nobody used: its count goes too, and no new one is made.
    clock.now += DAY_MS;
    expect(await runDurableObjectAlarm(desk())).toBe(true);
    expect(await count("tally")).toBe(0);
  });

  it("sign-in records whose time is up, and then it rests", async () => {
    // The tests before left records that end at their own moved clocks: this one starts with none.
    await runInDurableObject(desk(), async (_desk, state) => {
      state.storage.sql.exec("DELETE FROM kv");
      state.storage.sql.exec("DELETE FROM codes");
      await state.storage.deleteAlarm();
    });
    // Noon of today: the count of alarms below depends on which day the short-lived records end in, and a run in the
    // last hour before 00:00 UTC had one more (seen in CI at 23:13 UTC, 2026-12-23).
    const clock = useClock(Math.floor(Date.now() / DAY_MS) * DAY_MS + DAY_MS / 2);
    const started = clock.now;
    const { app } = await linked();
    app.close();
    await app.untilClosed();
    expect(await count("kv")).toBeGreaterThan(0);
    let rungs = 0;
    // Day after day with nobody there: each alarm sets the next, until the last record's end is past.
    for (let rung = 0; rung < 40 && (await runInDurableObject(desk(), (_desk, state) => state.storage.getAlarm())) !== null; rung += 1) {
      const alarm = await runInDurableObject(desk(), (_desk, state) => state.storage.getAlarm());
      clock.now = Math.max(clock.now, alarm ?? 0);
      await runDurableObjectAlarm(desk());
      rungs += 1;
    }
    // The longest-lived record is the registered client's and the grant's: 180 days (thirty until 2026-12-23).
    // The day after the sign-in, the day after that (an unused day's count), the records' end, and the day after it.
    expect(rungs).toBe(4);
    expect(clock.now - started).toBeLessThan((DEVICE_IDLE_DAYS + 2) * DAY_MS);
    expect(await count("kv")).toBe(0);
    expect(await count("tally")).toBe(0);
    expect(await runInDurableObject(desk(), (_desk, state) => state.storage.getAlarm())).toBeNull();
  });
});
