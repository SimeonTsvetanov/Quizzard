// A round's answer sheet in the real room (docs/online/EARLIER-ANSWERS.md): what the locks gathered is in the room's row
// and what came since in the sockets, so an evicted room wakes with both; a sheet far larger than any real one goes
// through SQLite and the host's socket whole; a game with declared rounds writes no more rows than one without.
import { EARLIER_MAX, type FrozenSet, type PhonePicture, type PhoneQuestion, ROUND_QUESTIONS_MAX, type Show, utf8Length } from "@simeonts/quizzard-quiz-online-core";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { type Host, type Seated, comeBack, hostIn, joinTeam, openRoom, question, roomStub, tablesOf, useClock } from "./room-flow.ts";
import { resetGate } from "./support.ts";

beforeEach(resetGate);

const text = (value: string): { readonly type: "open"; readonly text: string } => ({ type: "open", text: value });

/** Question `no` of the declared round, with the newest before it. */
function shown(no: number, type: "open" | "list" = "open"): Show {
  const asked = (each: number): PhoneQuestion => ({ ...question(each, type), of: ROUND_QUESTIONS_MAX });
  const from = Math.max(1, no - EARLIER_MAX);
  const earlier = Array.from({ length: no - from }, (_, index) => asked(from + index));
  return { at: "question", q: asked(no), clock: { run: true, leftMs: 1_000 }, round: "s1", soft: true, ...(earlier.length === 0 ? {} : { earlier }) };
}

async function answer(team: Seated, q: string, n: number, value: string): Promise<void> {
  team.phone.send({ t: "answer", q, n, given: text(value) });
  expect(await team.phone.next((message) => message.t === "saved" || message.t === "refused")).toEqual({ t: "saved", q, n });
}

/** Locks a question and returns what the room froze: the round's sheet. */
async function lock(host: Host, q: string, last = false): Promise<FrozenSet> {
  host.send({ t: "lock", q, ...(last ? { last: true as const } : {}) });
  const set = await host.host.nextOf("answers");
  expect(set.q).toBe(q);
  return set;
}

/** Q1 answered and gathered, Q2 on show, Q1 changed since: one version in the row, a newer one in the socket. */
async function midRound(): Promise<{ readonly pin: string; readonly key: string; readonly until: number; readonly host: Host; readonly lions: Seated }> {
  const opened = await openRoom();
  const host = await hostIn(opened);
  const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
  host.send({ t: "show", show: shown(1) });
  await answer(lions, "q-1", 1, "old");
  await lock(host, "q-1");
  host.send({ t: "show", show: shown(2) });
  await answer(lions, "q-2", 2, "two");
  await answer(lions, "q-1", 3, "new");
  return { ...opened, host, lions };
}

describe("a declared round and the room's sleep", () => {
  it("the sockets kept: a woken room gathers the newest version of every answer", async () => {
    useClock();
    const { pin, host, lions } = await midRound();
    await evictDurableObject(roomStub(pin));
    const set = await lock(host, "q-2", true);
    expect(set).toMatchObject({ round: "s1", last: true, by: { [lions.seat]: text("two") }, more: [{ q: "q-1", by: { [lions.seat]: text("new") }, at: { [lions.seat]: 3 } }] });
  });

  it("the phone drops while the room sleeps: its row holds what no lock had gathered, and it comes back to all of it", async () => {
    useClock();
    const { pin, host, lions } = await midRound();
    await evictDurableObject(roomStub(pin));
    lions.phone.close();
    await host.host.next((message) => message.t === "seat" && message.state === "away");
    expect(String((await tablesOf(pin))["seats"]?.[0]?.["saved"])).toContain("new");
    const again = await comeBack(pin, lions);
    await answer(again, "q-1", 4, "newest");
    const set = await lock(host, "q-2", true);
    expect(set.more).toEqual([{ q: "q-1", by: { [lions.seat]: text("newest") }, at: { [lions.seat]: 4 } }]);
  });

  it("a receipt reaches the team's phone and is written nowhere", async () => {
    useClock();
    const { pin, host, lions } = await midRound();
    await lock(host, "q-2", true);
    const receipt = { round: "s1", have: [{ q: "q-1", n: 3 }, { q: "q-2", n: 2 }] };
    host.send({ t: "receipt", to: { [lions.seat]: receipt } });
    expect(await lions.phone.nextOf("receipt")).toEqual({ t: "receipt", receipt });
    expect(JSON.stringify(await tablesOf(pin))).not.toContain('"have"');
  });
});

/** The first picture a phone that came back got. */
function pictureOf({ phone }: Seated): PhonePicture {
  const first = phone.got[0];
  if (first?.t !== "picture") throw new Error("no picture");
  return first.picture;
}

describe("a phone that reloads once the round is shut", () => {
  it("hears the round's questions with its answers from the row, also in a room that slept; the host is never sent them", async () => {
    useClock();
    const { host, lions, ...opened } = await midRound();
    const { pin } = opened;
    expect(await lock(host, "q-2", true)).not.toHaveProperty("asked");
    host.send({ t: "show", show: { at: "wait" } });
    await evictDurableObject(roomStub(pin));
    lions.phone.close();
    const again = await comeBack(pin, lions);
    const sheet = pictureOf(again).sheet;
    expect(sheet).toMatchObject({ round: "s1", shut: true });
    expect(sheet?.questions?.map((each) => [each.id, each.no, each.text]).sort()).toEqual([1, 2].map((no) => [question(no).id, question(no).no, question(no).text]));
    const back = await hostIn(opened, 100);
    expect(JSON.stringify(back.host.got[0])).not.toContain('"asked"');
  });

  it("hears nothing of a game the host started again: the row's sheet is dropped with the next show", async () => {
    useClock();
    const { pin, host, lions } = await midRound();
    await lock(host, "q-2", true);
    host.send({ t: "show", show: { at: "wait" }, over: true });
    await host.host.next((message) => message.t === "ack" && message.n === 5);
    expect((await tablesOf(pin))["room"]?.[0]?.["frozen"]).toBeNull();
    lions.phone.close();
    expect(pictureOf(await comeBack(pin, lions))).not.toHaveProperty("sheet");
  });
});

describe("the sheet's size", () => {
  it("50 questions of the longest answers a pad types, from 13 teams, are stored, read back after an eviction and sent whole", async () => {
    const clock = useClock();
    const opened = await openRoom();
    const host = await hostIn(opened);
    const teams: Seated[] = [];
    for (let no = 1; no <= 13; no += 1) teams.push(await joinTeam(opened.pin, `Team ${String(no)}`, `hero-${String(no)}`));
    const longest = { type: "list" as const, items: Array.from({ length: 4 }, () => "日".repeat(300)) };
    let set: FrozenSet | null = null;
    for (let no = 1; no <= ROUND_QUESTIONS_MAX; no += 1) {
      host.send({ t: "show", show: shown(no, "list") });
      const q = question(no).id;
      for (const team of teams) team.phone.send({ t: "answer", q, n: no, given: longest });
      for (const team of teams) await team.phone.next((message) => message.t === "saved" && message.q === q);
      if (no === ROUND_QUESTIONS_MAX) await evictDurableObject(roomStub(opened.pin));
      set = await lock(host, q, no === ROUND_QUESTIONS_MAX);
      clock.now += 5_000;
    }
    expect(set?.more).toHaveLength(ROUND_QUESTIONS_MAX - 1);
    const stored = String((await tablesOf(opened.pin))["room"]?.[0]?.["frozen"]);
    // Over two million bytes in one row and one frame: past the 2 MB of the older limits, a third of today's 8 MB.
    expect(utf8Length(stored)).toBeGreaterThan(2_000_000);
    const again = await hostIn(opened, 100);
    expect(again.host.closed).toBeNull();
    const seats = await runInDurableObject(roomStub(opened.pin), (_room, state) => state.storage.sql.exec("SELECT seat FROM seats").toArray().length);
    expect(seats).toBe(13);
  }, 60_000);
});
