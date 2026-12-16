// The two client models by example (ARCHITECTURE §4 "Three answer states", "Running numbers, whole picture"): the
// phone's answer states, what it sends again after `back`, its countdown and the version switch; the host's outbox,
// acknowledgements, resend after a reconnect, and the seats and answers the room reports.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import {
  HOST_START,
  type HostDown,
  type HostModel,
  type HostPicture,
  type PhoneDown,
  type PhoneModel,
  type PhonePicture,
  type PhoneQuestion,
  PROTOCOL,
  hostModel,
  phoneAnswerView,
  phoneLeftMs,
  phoneModel,
  phoneStart,
} from "../src/index.ts";

const Q1: PhoneQuestion = { id: "q1", no: 1, of: 2, text: "Capital?", type: "open" };
const paris: Given = { type: "open", text: "Paris" };
const rome: Given = { type: "open", text: "Rome" };
const PICTURE: PhonePicture = { v: PROTOCOL, state: "open", now: 1_000, lang: "en", name: "Lions", hero: "banana-nerd", n: 0, show: { at: "question", q: Q1, clock: { run: true, leftMs: 10_000 } }, ends: 11_000 };
const TOKEN = "T".repeat(22);

const down = (model: PhoneModel, message: PhoneDown, local = 0, v = PROTOCOL): ReturnType<typeof phoneModel> => phoneModel(model, { type: "down", frame: { v, message } }, local);

/** A phone seated on seat 1 with the first question open. */
function seated(): PhoneModel {
  const looking = phoneModel(phoneStart(), { type: "connect" }, 0).model;
  const joining = phoneModel(looking, { type: "join", name: "Lions", hero: "banana-nerd" }, 0).model;
  return down(joining, { t: "joined", seat: 1, token: TOKEN, picture: PICTURE }).model;
}

describe("phoneModel", () => {
  it("looks, joins, and comes back with its token", () => {
    const first = phoneModel(phoneStart(), { type: "connect" }, 0);
    expect(first.send).toEqual([{ t: "look" }]);
    const joining = phoneModel(first.model, { type: "join", name: "Lions", hero: "h" }, 0);
    expect(joining.send).toEqual([{ t: "join", name: "Lions", hero: "h" }]);
    expect(down(joining.model, { t: "lobby", lang: "en", taken: ["h"], state: "lobby" }).model.link).toBe("looking");
    const kept = phoneModel(phoneStart({ seat: 3, token: TOKEN }), { type: "connect" }, 0);
    expect(kept.send).toEqual([{ t: "back", seat: 3, token: TOKEN, n: 0 }]);
  });

  it("an answer is sending until the room saves that running number, then saved", () => {
    const typedOnce = phoneModel(seated(), { type: "answer", given: paris }, 0);
    expect(typedOnce.send).toEqual([{ t: "answer", q: "q1", n: 1, given: paris }]);
    const typedTwice = phoneModel(typedOnce.model, { type: "answer", given: rome }, 0).model;
    expect(phoneAnswerView(typedTwice)).toEqual({ given: rome, state: "sending" });
    const savedOne = down(typedTwice, { t: "saved", q: "q1", n: 1 }).model;
    expect(phoneAnswerView(savedOne)).toEqual({ given: rome, state: "sending" });
    expect(phoneAnswerView(down(savedOne, { t: "saved", q: "q1", n: 2 }).model)).toEqual({ given: rome, state: "saved" });
  });

  it("a late refusal makes the saved answer final; a shape refusal keeps it saved", () => {
    const saved = down(phoneModel(seated(), { type: "answer", given: paris }, 0).model, { t: "saved", q: "q1", n: 1 }).model;
    const sent = phoneModel(saved, { type: "answer", given: rome }, 0).model;
    expect(phoneAnswerView(down(sent, { t: "refused", q: "q1", n: 2, why: "shape" }).model)).toEqual({ given: paris, state: "saved" });
    const late = down(sent, { t: "refused", q: "q1", n: 2, why: "late" }).model;
    expect([phoneAnswerView(late), late.answers[0]?.refused]).toEqual([{ given: paris, state: "final" }, "late"]);
    expect(phoneModel(late, { type: "answer", given: rome }, 0).send).toEqual([]);
  });

  it("keeps the change the room refused as late, beside the saved answer that counts (P5b)", () => {
    const saved = down(phoneModel(seated(), { type: "answer", given: paris }, 0).model, { t: "saved", q: "q1", n: 1 }).model;
    const sent = phoneModel(saved, { type: "answer", given: rome }, 0).model;
    expect(down(sent, { t: "refused", q: "q1", n: 2, why: "late" }).model.answers[0]).toMatchObject({ saved: { given: paris }, final: true, late: { given: rome } });
    expect(down(sent, { t: "refused", q: "q1", n: 2, why: "shape" }).model.answers[0]?.late).toBeNull();
    const kept = down(down(sent, { t: "refused", q: "q1", n: 2, why: "late" }).model, { t: "picture", picture: { ...PICTURE, state: "locked", n: 1, own: { q: "q1", given: paris, final: true } } }).model;
    expect(kept.answers[0]?.late).toEqual({ given: rome });
  });

  it("a newer change saved after an older one was refused for its shape is just saved", () => {
    const two = phoneModel(phoneModel(seated(), { type: "answer", given: paris }, 0).model, { type: "answer", given: rome }, 0).model;
    const refusedOld = down(two, { t: "refused", q: "q1", n: 1, why: "shape" }).model;
    expect(refusedOld.answers[0]?.refused).toBe("shape");
    expect(down(refusedOld, { t: "saved", q: "q1", n: 2 }).model.answers[0]).toMatchObject({ saved: { given: rome }, refused: null });
  });

  it("keeps the question asked while the room waits, and the round's results until the next round opens (Moni 2026-12-16)", () => {
    const result = { q: "q1", right: "Paris", own: paris, mark: "right", points: 1 } as const;
    const waiting = down(seated(), { t: "picture", picture: { ...PICTURE, state: "idle", show: { at: "wait" }, ends: null } }).model;
    expect([waiting.asked[0]?.question.id, waiting.answers]).toEqual(["q1", []]);
    const revealed = down(waiting, { t: "result", result }).model;
    expect(down(revealed, { t: "picture", picture: { ...PICTURE, state: "idle", show: { at: "wait" }, ends: null } }).model.results).toEqual([result]);
    const next = down(revealed, { t: "picture", picture: { ...PICTURE, show: { at: "question", q: { ...Q1, id: "q2" }, clock: null } } }).model;
    expect([next.asked[0]?.question.id, next.results]).toEqual(["q2", [result]]);
    // Every question of the round stays known: the round's points screen writes the team's answers with their words.
    expect(next.seen.map((question) => question.id)).toEqual(["q1", "q2"]);
    const round = { no: 2, of: 3, name: "Music", kind: "standard" };
    const opened = down(next, { t: "picture", picture: { ...PICTURE, state: "idle", show: { at: "round", round }, ends: null } }).model;
    expect([opened.asked, opened.results, opened.seen]).toEqual([[], [], []]);
  });

  it("after `back`, sends again the newest answer the picture does not hold", () => {
    const typed = phoneModel(phoneModel(seated(), { type: "answer", given: paris }, 0).model, { type: "drop" }, 0).model;
    const offline = phoneModel(typed, { type: "answer", given: rome }, 0);
    expect(offline.send).toEqual([]);
    const back = phoneModel(offline.model, { type: "connect" }, 0);
    expect(back.send).toEqual([{ t: "back", seat: 1, token: TOKEN, n: 2 }]);
    const resync = down(back.model, { t: "picture", picture: { ...PICTURE, n: 1, own: { q: "q1", given: paris, final: false } } });
    expect(resync.send).toEqual([{ t: "answer", q: "q1", n: 2, given: rome }]);
    expect(phoneAnswerView(resync.model)).toEqual({ given: rome, state: "sending" });
  });

  it("a picture on a live link keeps answers on their way, and a locked one is final", () => {
    const typed = phoneModel(seated(), { type: "answer", given: paris }, 0).model;
    const same = down(typed, { t: "picture", picture: PICTURE });
    expect([same.send, phoneAnswerView(same.model)]).toEqual([[], { given: paris, state: "sending" }]);
    const locked = down(typed, { t: "picture", picture: { ...PICTURE, state: "locked", n: 1, own: { q: "q1", given: paris, final: true } } }).model;
    expect(phoneAnswerView(locked)).toEqual({ given: paris, state: "final" });
  });

  it("counts down from the picture's `ends − now` and its own elapsed time", () => {
    const model = down(seated(), { t: "picture", picture: PICTURE }, 500).model;
    expect([phoneLeftMs(model, 500), phoneLeftMs(model, 4_500), phoneLeftMs(model, 99_999)]).toEqual([10_000, 6_000, 0]);
    expect(phoneLeftMs(phoneStart(), 0)).toBeNull();
  });

  it("speaks the room's version after `bye version`, and leaves at any other bye", () => {
    const old = down(seated(), { t: "bye", why: "version" }, 0, PROTOCOL - 1).model;
    expect([old.link, old.speak]).toEqual(["off", PROTOCOL - 1]);
    const reload = down(seated(), { t: "bye", why: "version" }, 0, PROTOCOL - 2).model;
    expect([reload.link, reload.bye]).toEqual(["gone", "version"]);
    const removed = down(seated(), { t: "bye", why: "removed" }).model;
    expect([removed.link, removed.token]).toEqual(["gone", null]);
    expect(phoneModel(removed, { type: "connect" }, 0).send).toEqual([]);
  });

  it("edits, leaves and keeps a result", () => {
    expect(phoneModel(seated(), { type: "edit", name: "B", hero: "h" }, 0).send).toEqual([{ t: "edit", name: "B", hero: "h" }]);
    expect(phoneModel(seated(), { type: "leave" }, 0).send).toEqual([{ t: "leave" }]);
    const result = { q: "q1", right: "Paris", own: paris, mark: "right", points: 1 } as const;
    expect(down(seated(), { t: "result", result }).model.results).toEqual([result]);
  });
});

const ROOM: HostPicture = { v: PROTOCOL, state: "lobby", hostN: 0, now: 0, seats: [] };
const hostDown = (model: HostModel, message: HostDown): ReturnType<typeof hostModel> => hostModel(model, { type: "down", frame: { v: PROTOCOL, message } });

/** A host in its room. */
function inRoom(picture: HostPicture = ROOM): HostModel {
  return hostDown(hostModel(HOST_START, { type: "connect", key: "K".repeat(22) }).model, { t: "room", picture }).model;
}

describe("hostModel", () => {
  it("numbers its frames, keeps them until acknowledged, and opens a question on the ack", () => {
    const sent = hostModel(inRoom(), { type: "send", intent: { t: "show", show: { at: "question", q: Q1, clock: null } } });
    expect(sent.send).toEqual([{ t: "show", n: 1, show: { at: "question", q: Q1, clock: null } }]);
    const acked = hostDown(sent.model, { t: "ack", n: 1 }).model;
    expect(acked).toMatchObject({ outbox: [], state: "open", open: { q: "q1", answered: [] } });
    const answered = hostDown(hostDown(acked, { t: "answered", q: "q1", seat: 2 }).model, { t: "answered", q: "q1", seat: 2 }).model;
    expect(answered.open?.answered).toEqual([2]);
    const locked = hostDown(answered, { t: "answers", q: "q1", by: { 2: paris } }).model;
    expect(locked).toMatchObject({ state: "locked", open: null, frozen: { q: "q1", by: { 2: paris } } });
    const idle = hostDown(hostModel(locked, { type: "send", intent: { t: "show", show: { at: "wait" } } }).model, { t: "ack", n: 2 }).model;
    const ended = hostDown(hostModel(idle, { type: "send", intent: { t: "end" } }).model, { t: "ack", n: 3 }).model;
    expect([idle.state, ended.state]).toEqual(["idle", "ended"]);
  });

  it("keeps frames made while away and sends again those above the picture's `hostN`", () => {
    const away = hostModel(inRoom(), { type: "drop" }).model;
    const queued = hostModel(hostModel(away, { type: "send", intent: { t: "show", show: { at: "wait" } } }).model, { type: "send", intent: { t: "end" } });
    expect(queued.send).toEqual([]);
    const waiting = hostModel(queued.model, { type: "connect", key: "K".repeat(22) }).model;
    const back = hostDown(waiting, { t: "room", picture: ROOM });
    expect(back.send).toEqual([{ t: "show", n: 1, show: { at: "wait" } }, { t: "end", n: 2 }]);
    const half = hostDown(waiting, { t: "room", picture: { ...ROOM, hostN: 1, state: "idle" } });
    expect([half.send, half.model.n]).toEqual([[{ t: "end", n: 2 }], 2]);
  });

  it("a reloaded host takes its number from the picture; a live link drops what the picture holds", () => {
    expect(inRoom({ ...ROOM, hostN: 12 }).n).toBe(12);
    const sent = hostModel(inRoom(), { type: "send", intent: { t: "end" } }).model;
    const again = hostDown(sent, { t: "room", picture: { ...ROOM, hostN: 1, state: "ended" } });
    expect([again.send, again.model.outbox, again.model.state]).toEqual([[], [], "ended"]);
  });

  it("tracks seats in, away and gone, and stops at a bye", () => {
    const joined = hostDown(inRoom(), { t: "seat", seat: 2, name: "B", hero: "h", state: "in" }).model;
    const two = hostDown(joined, { t: "seat", seat: 1, name: "A", hero: "h", state: "away" }).model;
    expect(two.seats.map((seat) => seat.seat)).toEqual([1, 2]);
    expect(hostDown(two, { t: "seat", seat: 1, name: "A", hero: "h", state: "gone" }).model.seats).toHaveLength(1);
    const gone = hostDown(two, { t: "bye", why: "replaced" }).model;
    expect([gone.link, hostModel(gone, { type: "send", intent: { t: "end" } }).send]).toEqual(["gone", []]);
  });
});
