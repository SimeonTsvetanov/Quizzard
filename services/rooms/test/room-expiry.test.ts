// A room's end, two ways (docs/online/ARCHITECTURE.md §5 "Alarm"; SPEC O7): the alarm says `bye expired` and wipes
// everything; and without an alarm, the first entry after `until` — a frame, a new socket — wipes it. A PIN drawn again
// over a dead room starts clean. The room's clock is `Date.now`, moved by the test; the real alarm is ten hours away.
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { hostIn, joinTeam, openRoom, question, roomStub, tablesOf, useClock } from "./room-flow.ts";
import { Client } from "./socket.ts";
import { forcePins, resetGate } from "./support.ts";

async function alarmOf(pin: string): Promise<number | null> {
  return runInDurableObject(roomStub(pin), (_room, state) => state.storage.getAlarm());
}

beforeEach(resetGate);

describe("the alarm", () => {
  it("at the room's end: every socket hears bye expired and is closed, the tables are gone, no alarm is left", async () => {
    const clock = useClock();
    const opened = await openRoom();
    const { host, send } = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    send({ t: "show", show: { at: "question", q: question(1), clock: null } });
    await lions.phone.nextOf("picture");
    expect(await alarmOf(opened.pin)).toBe(opened.until);
    clock.now = opened.until;
    expect(await runDurableObjectAlarm(roomStub(opened.pin))).toBe(true);
    expect(await lions.phone.nextOf("bye")).toEqual({ t: "bye", why: "expired" });
    expect(await host.nextOf("bye")).toEqual({ t: "bye", why: "expired" });
    expect(await lions.phone.whenClosed()).toEqual({ code: 1000, reason: "bye" });
    expect(await tablesOf(opened.pin)).toEqual({});
    expect(await alarmOf(opened.pin)).toBeNull();
  });

  it("an early alarm wipes nothing and is set again at the room's end", async () => {
    useClock();
    const opened = await openRoom();
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    expect(await runDurableObjectAlarm(roomStub(opened.pin))).toBe(true);
    expect(await alarmOf(opened.pin)).toBe(opened.until);
    expect((await tablesOf(opened.pin))["seats"]).toHaveLength(1);
    expect(lions.phone.closed).toBeNull();
  });

  it("the host's end moves the alarm to thirty minutes later", async () => {
    const clock = useClock();
    const opened = await openRoom();
    const { send, host } = await hostIn(opened);
    send({ t: "end" });
    await host.nextOf("ack");
    expect(await alarmOf(opened.pin)).toBe(clock.now + 30 * 60 * 1000);
  });
});

describe("the second way: the clock past `until`, no alarm run", () => {
  it("the next frame wipes the room first: everyone hears bye expired, the tables and the alarm are gone", async () => {
    const clock = useClock();
    const opened = await openRoom();
    const { host } = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    clock.now = opened.until + 1;
    lions.phone.send({ t: "look" });
    expect(await lions.phone.nextOf("bye")).toEqual({ t: "bye", why: "expired" });
    expect(await host.nextOf("bye")).toEqual({ t: "bye", why: "expired" });
    expect(await tablesOf(opened.pin)).toEqual({});
    expect(await alarmOf(opened.pin)).toBeNull();
  });

  it("a new socket wipes it too; the phone that comes back then hears there is no room", async () => {
    const clock = useClock();
    const opened = await openRoom();
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    lions.phone.close();
    clock.now = opened.until;
    const back = await Client.open(opened.pin, "phone");
    expect(await tablesOf(opened.pin)).toEqual({});
    back.send({ t: "back", seat: lions.seat, token: lions.token, n: 0 });
    expect(await back.nextOf("bye")).toEqual({ t: "bye", why: "none" });
    expect(await alarmOf(opened.pin)).toBeNull();
  });
});

describe("a PIN drawn again", () => {
  it("over a dead room starts clean: the old phones hear bye expired, no seat or key survives", async () => {
    const clock = useClock();
    forcePins(["424242", "424242"]);
    const first = await openRoom();
    const lions = await joinTeam(first.pin, "Lions", "banana-nerd");
    clock.now = first.until;
    const second = await openRoom();
    expect(second.pin).toBe(first.pin);
    expect(await lions.phone.nextOf("bye")).toEqual({ t: "bye", why: "expired" });
    const { host } = await hostIn(second);
    expect(host.got[0]).toMatchObject({ t: "room", picture: { state: "lobby", seats: [] } });
    const tables = await tablesOf(second.pin);
    expect(tables["seats"]).toEqual([]);
    expect(tables["room"]).toEqual([expect.objectContaining({ until: second.until, created: clock.now })]);
    const old = await Client.open(first.pin, "host");
    old.send({ t: "host", key: first.key });
    expect(await old.whenClosed()).toEqual({ code: 1008, reason: "key" });
  });
});
