// The room at its edges (review of the host side and of the room server, 2026-12-16): a room the host ended comes back
// into play when the host shows something again; a wrong host key hears `bye expired`; a lock the room cannot apply
// still gets an `answers`; a phone never holds more answers than its socket's attachment can carry.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import {
  ATTACHMENT_MAX_BYTES,
  type HostIntent,
  type PhoneQuestion,
  ROOM_AFTER_END_MS,
  ROOM_LIFETIME_MS,
  answerFault,
  fitsAttachment,
  rowsWritten,
} from "../src/index.ts";
import { type Shell, connectHost, joinTeam, makeShell } from "./room-shell.ts";

const Q1: PhoneQuestion = { id: "q1", no: 1, of: 2, text: "Capital of France?", type: "open" };

/** A room with a host and one team in the lobby; `send` numbers the host's frames. */
function room(): { shell: Shell; send: (intent: HostIntent) => void } {
  const shell = makeShell();
  connectHost(shell);
  joinTeam(shell, "p1", "Lions", "banana-nerd");
  let n = 0;
  const send = (intent: HostIntent): void => {
    n += 1;
    shell.frame("host", { ...intent, n });
  };
  return { shell, send };
}

describe("a room after the end", () => {
  it("a later show puts it back in play until its lifetime's end, with one row; `end` again brings the end back", () => {
    const { shell, send } = room();
    shell.now = 5_000;
    send({ t: "end" });
    expect(shell.room.stored.room).toMatchObject({ state: "ended", until: 5_000 + ROOM_AFTER_END_MS });
    const before = rowsWritten(shell.store);
    send({ t: "show", show: { at: "question", q: Q1, clock: null } });
    expect(rowsWritten(shell.store) - before).toBe(1);
    expect(shell.room.stored.room).toMatchObject({ state: "open", until: 1_000 + ROOM_LIFETIME_MS, lifetimeEnd: 1_000 + ROOM_LIFETIME_MS });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { state: "open", show: { at: "question" } } });
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: { type: "open", text: "Paris" } });
    send({ t: "lock", q: "q1" });
    expect(shell.last("host")).toEqual({ t: "ack", n: 3 });
    expect(shell.sent("host")).toContainEqual({ t: "answers", q: "q1", by: { 1: { type: "open", text: "Paris" } } });
    shell.now = 1_000 + ROOM_LIFETIME_MS - 60_000;
    send({ t: "end" });
    expect(shell.room.stored.room?.until).toBe(1_000 + ROOM_LIFETIME_MS);
  });

  it("showing the end again changes nothing; the alarm `end` brought forward comes early and is set again", () => {
    const { shell, send } = room();
    send({ t: "end" });
    const writes = shell.store.length;
    send({ t: "show", show: { at: "end" } });
    expect(shell.store.length).toBe(writes);
    send({ t: "show", show: { at: "wait" } });
    shell.now = 1_000 + ROOM_AFTER_END_MS;
    shell.step({ type: "alarm" });
    expect(shell.store.slice(-2).map((op) => op.op)).toEqual(["setAlarm", "putRoom"]);
    expect(shell.room.stored.room?.state).toBe("idle");
  });

  it("a room whose time has really passed stays gone", () => {
    const { shell, send } = room();
    send({ t: "end" });
    shell.now = 1_000 + ROOM_AFTER_END_MS;
    shell.step({ type: "alarm" });
    send({ t: "show", show: { at: "wait" } });
    expect(shell.room.stored.room).toBeNull();
  });
});

describe("the host's key and its lock", () => {
  it("a wrong key hears `bye expired`, then its socket closes", () => {
    const shell = makeShell();
    shell.step({ type: "opened", conn: "old" });
    shell.frame("old", { t: "host", key: "K".repeat(22) });
    expect(shell.out.filter((item) => item.to === "old" && item.kind !== "hash")).toEqual([
      { kind: "host", to: "old", message: { t: "bye", why: "expired" } },
      { kind: "close", to: "old", why: "key" },
    ]);
  });

  it("a lock of a question the room is not open on gets it with no answers, written as the last lock (one row)", () => {
    const { shell, send } = room();
    send({ t: "show", show: { at: "wait" } });
    const before = rowsWritten(shell.store);
    send({ t: "lock", q: "q7" });
    expect(shell.sent("host").slice(-2)).toEqual([{ t: "answers", q: "q7", by: {} }, { t: "ack", n: 2 }]);
    expect(shell.room.stored.room).toMatchObject({ state: "idle", frozen: { q: "q7", by: {} } });
    expect(rowsWritten(shell.store) - before).toBe(1);
  });

  it("a late or repeated lock still gets the real frozen set, and writes nothing", () => {
    const { shell, send } = room();
    send({ t: "show", show: { at: "question", q: Q1, clock: null } });
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: { type: "open", text: "Paris" } });
    send({ t: "lock", q: "q1" });
    const writes = shell.store.length;
    send({ t: "lock", q: "q1" });
    send({ t: "lock", q: "q2" });
    const real = { t: "answers", q: "q1", by: { 1: { type: "open", text: "Paris" } } };
    expect(shell.sent("host").filter((message) => message.t === "answers")).toEqual([real, real, real]);
    expect(shell.store.length).toBe(writes);
  });
});

/** The largest answer of two-byte text a list question accepts: Cyrillic letters with seven combining marks (8 units each). */
function largestAnswer(question: PhoneQuestion): Given {
  const items = (graphemes: number): Given => ({ type: "list", items: Array.from({ length: question.asks ?? 1 }, () => `\u0436${"\u0308".repeat(7)}`.repeat(graphemes)) });
  let size = 1;
  while (answerFault(question, items(size + 1)) === null) size += 1;
  return items(size);
}

describe("a phone's attachment", () => {
  it(`never passes ${String(ATTACHMENT_MAX_BYTES)} bytes: a Golden pyramid's four answers at their largest, the last refused (size)`, () => {
    const { shell, send } = room();
    const asked = (no: number): PhoneQuestion => ({ id: `p${String(no)}`, no, of: 4, text: `Name ${String(no)}`, type: "list", asks: no });
    send({ t: "show", show: { at: "question", q: asked(1), more: [asked(2), asked(3), asked(4)], clock: null } });
    for (let no = 1; no <= 4; no += 1) {
      shell.now += 1_000;
      shell.frame("p1", { t: "answer", q: `p${String(no)}`, n: no, given: largestAnswer(asked(no)) });
    }
    expect(shell.sent("p1").slice(-4)).toEqual([
      { t: "saved", q: "p1", n: 1 },
      { t: "saved", q: "p2", n: 2 },
      { t: "saved", q: "p3", n: 3 },
      { t: "refused", q: "p4", n: 4, why: "size" },
    ]);
    expect(fitsAttachment({ conn: "p1", attachment: shell.room.sockets["p1"] })).toBe(true);
  });
});
