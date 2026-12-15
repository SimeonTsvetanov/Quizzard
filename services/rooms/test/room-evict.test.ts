// D1 (docs/online/ARCHITECTURE.md §10): a confirmed answer lives only in its socket's attachment until the lock. These
// tests evict the real `Room` mid-question — sockets kept (hibernation) or closed — and check that the room wakes whole:
// rows re-read from SQLite, sockets and their confirmed answers rebuilt from the attachments.
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { type Host, type Seated, comeBack, hostIn, joinTeam, openRoom, question, roomStub, tablesOf, useClock } from "./room-flow.ts";
import { resetGate } from "./support.ts";

const Q1 = question(1);

/** A room with a host, three teams and Q1 open; Lions and Tigers have answered. */
async function midQuestion(): Promise<{ pin: string; key: string; host: Host; teams: readonly Seated[] }> {
  const opened = await openRoom();
  const host = await hostIn(opened);
  const teams = [await joinTeam(opened.pin, "Lions", "banana-nerd"), await joinTeam(opened.pin, "Tigers", "cactus-cool"), await joinTeam(opened.pin, "Owls", "owl-wise")];
  host.send({ t: "show", show: { at: "question", q: Q1, clock: { run: true, leftMs: 60_000 } } });
  for (const [index, team] of teams.slice(0, 2).entries()) {
    await team.phone.nextOf("picture");
    team.phone.send({ t: "answer", q: Q1.id, n: 1, given: { type: "open", text: `answer ${String(index)}` } });
    await team.phone.nextOf("saved");
  }
  await host.host.nextOf("answered");
  await host.host.nextOf("answered");
  return { ...opened, host, teams };
}

beforeEach(resetGate);

describe("eviction with the sockets kept (hibernation)", () => {
  it("the next frame wakes a whole room: answers confirmed before the eviction are in the frozen set at the lock", async () => {
    useClock();
    const { pin, host, teams } = await midQuestion();
    const [lions, tigers, owls] = teams;
    if (lions === undefined || tigers === undefined || owls === undefined) throw new Error("three teams");
    // Nothing of the answers was written: they are in the attachments only.
    expect((await tablesOf(pin))["seats"]?.map((seat) => seat["saved"])).toEqual([null, null, null]);
    await evictDurableObject(roomStub(pin));

    owls.phone.send({ t: "answer", q: Q1.id, n: 1, given: { type: "open", text: "answer 2" } });
    expect(await owls.phone.nextOf("saved")).toEqual({ t: "saved", q: Q1.id, n: 1 });
    expect(await host.host.nextOf("answered")).toEqual({ t: "answered", q: Q1.id, seat: owls.seat });
    host.send({ t: "lock", q: Q1.id });
    const answers = await host.host.nextOf("answers");
    expect(answers.by).toEqual({
      [lions.seat]: { type: "open", text: "answer 0" },
      [tigers.seat]: { type: "open", text: "answer 1" },
      [owls.seat]: { type: "open", text: "answer 2" },
    });
    for (const team of teams) expect(team.phone.closed).toBeNull();
  });

  // Found in ON-03b: the close wakes the object and `webSocketClose` runs, but the socket is no longer open, so the room
  // rebuilt from the open sockets would not know it — the handler hands the closing socket's attachment in (`adopt`).
  it("a phone that drops while the room sleeps wakes it: its close handler writes the confirmed answer to its seat", async () => {
    useClock();
    const { pin, host, teams } = await midQuestion();
    const [lions, tigers] = teams;
    if (lions === undefined || tigers === undefined) throw new Error("two teams");
    await evictDurableObject(roomStub(pin));
    lions.phone.close();
    expect(await host.host.next((message) => message.t === "seat" && message.state === "away")).toMatchObject({ seat: lions.seat });
    const saved = (await tablesOf(pin))["seats"]?.map((seat) => seat["saved"]);
    expect(saved).toEqual([expect.stringContaining('"answer 0"'), null, null]);
    host.send({ t: "lock", q: Q1.id });
    expect((await host.host.nextOf("answers")).by).toEqual({
      [lions.seat]: { type: "open", text: "answer 0" },
      [tigers.seat]: { type: "open", text: "answer 1" },
    });
  });

  it("a socket the room closed itself is dropped once: no second away, no second row, when its close handler runs", async () => {
    useClock();
    const { pin, host, teams } = await midQuestion();
    const lions = teams[0];
    if (lions === undefined) throw new Error("a team");
    const before = await runInDurableObject(roomStub(pin), (room) => room.rows.sql);
    host.send({ t: "seat", seat: lions.seat, remove: true });
    expect(await lions.phone.nextOf("bye")).toEqual({ t: "bye", why: "removed" });
    await lions.phone.whenClosed();
    await host.host.nextOf("ack");
    host.send({ t: "lock", q: Q1.id });
    await host.host.nextOf("answers");
    expect(host.host.got.filter((message) => message?.t === "seat" && message.seat === lions.seat && message.state !== "in")).toEqual([
      { t: "seat", seat: lions.seat, name: "Lions", hero: "banana-nerd", state: "gone" },
    ]);
    // The removal's seat row and the lock's room row; nothing for the close.
    expect(await runInDurableObject(roomStub(pin), (room) => room.rows.sql)).toBe(before + 2);
  });

  it("the host's running number survives in its attachment: the next number is applied, an old one gets the picture", async () => {
    useClock();
    const { pin, host } = await midQuestion();
    await evictDurableObject(roomStub(pin));
    host.send({ t: "lock", q: Q1.id });
    expect(await host.host.nextOf("ack")).toEqual({ t: "ack", n: 2 });
    host.host.send({ t: "lock", n: 2, q: Q1.id });
    expect(await host.host.nextOf("room")).toMatchObject({ picture: { state: "locked", hostN: 2 } });
  });
});

describe("eviction with the sockets closed", () => {
  it("no close handler runs: confirmed answers are lost from the room; a phone that comes back sends its answer again", async () => {
    useClock();
    const { pin, key, teams } = await midQuestion();
    const [lions, tigers] = teams;
    if (lions === undefined || tigers === undefined) throw new Error("two teams");
    await evictDurableObject(roomStub(pin), { webSockets: "close" });
    expect(await lions.phone.whenClosed()).toMatchObject({ code: 1006 });
    // Had `webSocketClose` run, each confirmed answer would now be in its seat's row (D1's write at close).
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect((await tablesOf(pin))["seats"]?.map((seat) => seat["saved"])).toEqual([null, null, null]);

    // Lions' phone is awake: it comes back holding n 1, sees the room's n 0 and no answer of its own, and sends again.
    const back = await comeBack(pin, lions, 1);
    expect(back.phone.got.at(-1)).toMatchObject({ t: "picture", picture: { state: "open", n: 0 } });
    expect(back.phone.got.at(-1)).not.toHaveProperty("picture.own");
    back.phone.send({ t: "answer", q: Q1.id, n: 1, given: { type: "open", text: "answer 0" } });
    await back.phone.nextOf("saved");
    // Tigers' phone sleeps: its confirmed answer is missing at the lock (ARCHITECTURE §10 risk 2).
    const host = await hostIn({ pin, key, until: 0 }, 1);
    host.send({ t: "lock", q: Q1.id });
    expect((await host.host.nextOf("answers")).by).toEqual({ [lions.seat]: { type: "open", text: "answer 0" } });
  });
});
