// The real `Room` at its edges (security review of the room server, 2026-12-16): a Golden pyramid's four answers at
// their largest never make a phone's attachment more than the runtime takes; a room the host ended comes back into play;
// tables written before the row counts existed are read and written on.
import { type PhoneQuestion, type PhoneUp, ROOM_LIFETIME_MS, answerFault } from "@simeonts/quizzard-quiz-online-core";
import { runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { attachedOf } from "../src/sockets.ts";
import { RoomStore } from "../src/store.ts";
import { hostIn, joinTeam, openRoom, question, roomStub, tablesOf, useClock } from "./room-flow.ts";
import { resetGate } from "./support.ts";

type Given = NonNullable<Extract<PhoneUp, { t: "answer" }>["given"]>;

const asked = (no: number): PhoneQuestion => ({ id: `p-${String(no)}`, no, of: 4, text: `Name ${String(no)} rivers`, type: "list", asks: no });

/** The largest answer of two-byte text a question takes: Cyrillic letters with seven combining marks (8 UTF-16 units each). */
function largestAnswer(question: PhoneQuestion): Given {
  const items = (graphemes: number): Given => ({ type: "list", items: Array.from({ length: question.asks ?? 1 }, () => `ж${"̈".repeat(7)}`.repeat(graphemes)) });
  let size = 1;
  while (answerFault(question, items(size + 1)) === null) size += 1;
  return items(size);
}

beforeEach(resetGate);

describe("a phone's attachment", () => {
  it("a Golden pyramid with all four answers at their largest: three are kept, the fourth refused (size), nothing throws", async () => {
    useClock();
    const opened = await openRoom();
    const host = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    host.send({ t: "show", show: { at: "question", q: asked(1), more: [asked(2), asked(3), asked(4)], clock: null } });
    await lions.phone.nextOf("picture");
    const said = [];
    for (let no = 1; no <= 4; no += 1) {
      lions.phone.send({ t: "answer", q: `p-${String(no)}`, n: no, given: largestAnswer(asked(no)) });
      said.push(await lions.phone.next((message) => message.t === "saved" || message.t === "refused"));
    }
    expect(said.map((message) => message.t)).toEqual(["saved", "saved", "saved", "refused"]);
    expect(said[3]).toEqual({ t: "refused", q: "p-4", n: 4, why: "size" });
    const held = await runInDurableObject(roomStub(opened.pin), (_room, state) =>
      state.getWebSockets().map((ws) => {
        const attached = attachedOf(ws);
        return attached?.attachment.role.kind === "phone" ? attached.attachment.role.held.length : 0;
      }),
    );
    expect(Math.max(...held)).toBe(3);
    host.send({ t: "lock", q: "p-1" });
    const frozen = await host.host.nextOf("answers");
    expect([frozen.by, ...(frozen.more ?? []).map((each) => each.by)].map((by) => Object.keys(by).length)).toEqual([1, 1, 1, 0]);
    expect(lions.phone.closed).toBeNull();
  });
});

describe("a room after the end", () => {
  it("the host's next show puts it back in play: phones get the question, its end is the room's lifetime again", async () => {
    const clock = useClock();
    const opened = await openRoom();
    const host = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    host.send({ t: "end" });
    expect(await lions.phone.nextOf("picture")).toMatchObject({ picture: { state: "ended" } });
    clock.now += 60_000;
    host.send({ t: "show", show: { at: "question", q: question(2), clock: null } });
    expect(await lions.phone.nextOf("picture")).toMatchObject({ picture: { state: "open", show: { at: "question" } } });
    const room = (await tablesOf(opened.pin))["room"]?.[0];
    expect(room?.["until"]).toBe(room?.["lifetime_end"]);
    expect(Number(room?.["until"]) - Number(room?.["created"])).toBeLessThanOrEqual(ROOM_LIFETIME_MS);
  });
});

describe("tables written before the row counts", () => {
  it("get the new columns on the first wake; old rows read 0 rows written and their lifetime from `created`", async () => {
    await runInDurableObject(roomStub("424242"), async (_room, state) => {
      const sql = state.storage.sql;
      sql.exec(
        "CREATE TABLE room (id INTEGER PRIMARY KEY CHECK (id = 1), v INTEGER NOT NULL, key_hash TEXT NOT NULL, created INTEGER NOT NULL, until INTEGER NOT NULL, lang TEXT NOT NULL, state TEXT NOT NULL, host_n INTEGER NOT NULL, show TEXT NOT NULL, ends INTEGER, opening INTEGER NOT NULL, frozen TEXT)",
      );
      sql.exec("CREATE TABLE seats (seat INTEGER PRIMARY KEY, name TEXT NOT NULL, hero TEXT NOT NULL, token_hash TEXT NOT NULL, gone INTEGER NOT NULL, n INTEGER NOT NULL, saved TEXT)");
      sql.exec(`INSERT INTO room VALUES (1, 1, 'h', 1000, ${String(1_000 + ROOM_LIFETIME_MS)}, 'en', 'lobby', 0, '{"at":"lobby"}', NULL, 0, NULL)`);
      sql.exec("INSERT INTO seats VALUES (1, 'Lions', 'banana-nerd', 't', 0, 0, NULL)");
      const store = new RoomStore(state.storage);
      const stored = store.load();
      expect(stored.room).toMatchObject({ written: 0, lifetimeEnd: 1_000 + ROOM_LIFETIME_MS });
      expect(stored.seats[1]).toMatchObject({ written: 0, renames: 0, joins: 1, free: false });
      const seat = stored.seats[1];
      if (seat === undefined) throw new Error("the old seat");
      await store.apply([{ op: "putSeat", row: { ...seat, name: "Bears", written: 1 } }]);
      expect(new RoomStore(state.storage).load().seats[1]).toMatchObject({ name: "Bears", written: 1 });
      await store.deleteAll();
    });
  });
});
