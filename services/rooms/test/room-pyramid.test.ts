// A screen of several questions over real sockets (PLAN ON-07b): the host shows a Golden pyramid's four questions at
// once (`more`), a phone answers two of them, drops while the room sleeps — its close writes both answers to its seat,
// in one row — and the lock freezes all four. A seat row written as one answer, before screens asked several, still reads.
import { evictDurableObject } from "cloudflare:test";
import type { HeldAnswer, PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { beforeEach, describe, expect, it } from "vitest";
import { savedOf, savedText } from "../src/store-rows.ts";
import { hostIn, joinTeam, openRoom, roomStub, tablesOf, useClock } from "./room-flow.ts";
import { resetGate } from "./support.ts";

const asked = (no: number): PhoneQuestion => ({ id: `p-${String(no)}`, no, of: 4, text: `Name ${String(no)} rivers`, type: "list", asks: no });
const list = (...items: string[]) => ({ type: "list" as const, items });

beforeEach(resetGate);

describe("a Golden pyramid's screen", () => {
  it("a phone answers two of its questions; dropped while the room sleeps, both are written and frozen at the lock", async () => {
    useClock();
    const opened = await openRoom();
    const host = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    host.send({ t: "show", show: { at: "question", q: asked(1), more: [asked(2), asked(3), asked(4)], clock: { run: true, leftMs: 60_000 } } });
    await lions.phone.nextOf("picture");
    lions.phone.send({ t: "answer", q: "p-2", n: 1, given: list("Danube", "Rhine") });
    expect(await lions.phone.nextOf("saved")).toEqual({ t: "saved", q: "p-2", n: 1 });
    lions.phone.send({ t: "answer", q: "p-4", n: 2, given: list("Elbe") });
    expect(await lions.phone.nextOf("saved")).toEqual({ t: "saved", q: "p-4", n: 2 });
    expect(await host.host.nextOf("answered")).toEqual({ t: "answered", q: "p-1", seat: lions.seat });

    await evictDurableObject(roomStub(opened.pin));
    lions.phone.close();
    await host.host.next((message) => message.t === "seat" && message.state === "away");
    const saved = (await tablesOf(opened.pin))["seats"]?.[0]?.["saved"];
    expect(savedOf(typeof saved === "string" ? saved : null).map((held) => held.q)).toEqual(["p-2", "p-4"]);

    host.send({ t: "lock", q: "p-1" });
    expect(await host.host.nextOf("answers")).toEqual({
      t: "answers",
      q: "p-1",
      by: {},
      more: [{ q: "p-2", by: { [lions.seat]: list("Danube", "Rhine") } }, { q: "p-3", by: {} }, { q: "p-4", by: { [lions.seat]: list("Elbe") } }],
    });
  });

  // Moni's game of 2026-12-25 (site 0.82.0): when the time ran out the host's page showed the first question again,
  // alone; the room took that as the screen's questions and froze the answers to that one only.
  it("a show of the open question that names it alone changes the clock only: all ten answers are frozen, across a sleep", async () => {
    useClock();
    const opened = await openRoom();
    const host = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    host.send({ t: "show", show: { at: "question", q: asked(1), more: [asked(2), asked(3), asked(4)], clock: { run: true, leftMs: 60_000 } } });
    await lions.phone.nextOf("picture");
    const given = [list("Danube"), list("Danube", "Rhine"), list("Danube", "Rhine", "Elbe"), list("Danube", "Rhine", "Elbe", "Oder")];
    for (const [index, answer] of given.entries()) {
      lions.phone.send({ t: "answer", q: `p-${String(index + 1)}`, n: index + 1, given: answer });
      expect(await lions.phone.nextOf("saved")).toEqual({ t: "saved", q: `p-${String(index + 1)}`, n: index + 1 });
    }
    await evictDurableObject(roomStub(opened.pin));
    host.send({ t: "show", show: { at: "question", q: asked(1), clock: { run: false, leftMs: 0 } } });
    const picture = await lions.phone.nextOf("picture");
    expect(picture.picture.show).toMatchObject({ at: "question", q: { id: "p-1" }, more: [{ id: "p-2" }, { id: "p-3" }, { id: "p-4" }], clock: { run: false, leftMs: 0 } });
    expect(picture.picture.ownMore?.map((own) => own.given)).toEqual(given.slice(1));
    host.send({ t: "lock", q: "p-1" });
    expect(await host.host.nextOf("answers")).toEqual({
      t: "answers",
      q: "p-1",
      by: { [lions.seat]: given[0] },
      more: [2, 3, 4].map((no) => ({ q: `p-${String(no)}`, by: { [lions.seat]: given[no - 1] } })),
    });
  });
});

describe("a seat's saved answers in SQLite", () => {
  const held: HeldAnswer = { opening: 2, q: "q-1", n: 3, given: { type: "open", text: "Paris" } };

  it("none is NULL, one or more a list; each reads back as written", () => {
    expect(savedText([])).toBeNull();
    expect(savedOf(savedText([]))).toEqual([]);
    expect(savedOf(savedText([held, { ...held, q: "q-2", n: 4 }]))).toEqual([held, { ...held, q: "q-2", n: 4 }]);
  });

  it("a row written as one answer, before a screen asked several, reads as a list of it", () => {
    expect(savedOf(JSON.stringify(held))).toEqual([held]);
  });
});
