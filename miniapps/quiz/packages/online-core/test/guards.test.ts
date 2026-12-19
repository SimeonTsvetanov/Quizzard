// The frame readers by example (ARCHITECTURE §4): what each union accepts, every limit at its edge, and what is dropped
// — unknown `t`, missing or wrong fields, out-of-range values, an oversized frame, a wrong mark or version.
import { describe, expect, it } from "vitest";
import {
  ANSWER_TEXT_MAX,
  HOST_FRAME_MAX_BYTES,
  LIST_ITEMS_MAX,
  MAX_SEATS,
  NAME_MAX,
  ONLINE_MARK,
  PHONE_FRAME_MAX_BYTES,
  PROTOCOL,
  type PhoneQuestion,
  ROOM_LIFETIME_MS,
  readFrame,
  readHostDown,
  readHostUp,
  readPhoneDown,
  readPhoneUp,
  wrapFrame,
} from "../src/index.ts";

const TOKEN = "AAAAAAAAAAAAAAAAAAAA_-";
const QUESTION: PhoneQuestion = { id: "q1", no: 1, of: 10, text: "Capital of France?", type: "choice", options: [{ id: "a", text: "Paris" }, { id: "b", text: "Rome" }] };
const seats = (count: number): Record<string, unknown> => Object.fromEntries(Array.from({ length: count }, (_, index) => [String(index + 1), { type: "digit", digit: 1 }]));
const frame = (body: Readonly<Record<string, unknown>>): string => JSON.stringify({ mark: ONLINE_MARK, v: PROTOCOL, ...body });

describe("readPhoneUp", () => {
  it("reads each message of a phone", () => {
    expect(readPhoneUp({ t: "look" })).toEqual({ t: "look" });
    expect(readPhoneUp({ t: "join", name: "The Owls", hero: "banana-nerd" })).toEqual({ t: "join", name: "The Owls", hero: "banana-nerd" });
    expect(readPhoneUp({ t: "back", seat: 3, token: TOKEN, n: 0 })).toEqual({ t: "back", seat: 3, token: TOKEN, n: 0 });
    expect(readPhoneUp({ t: "answer", q: "q1", n: 2, given: null })).toEqual({ t: "answer", q: "q1", n: 2, given: null });
    expect(readPhoneUp({ t: "answer", q: "q1", n: 2, given: { type: "list", items: ["a", ""] } })).toEqual({ t: "answer", q: "q1", n: 2, given: { type: "list", items: ["a", ""] } });
  });

  it("drops an unknown t, a missing t and a non-object", () => {
    for (const raw of [{ t: "shout" }, { t: "toString" }, { t: "__proto__" }, { name: "x" }, [], "look", 7, null, undefined]) expect(readPhoneUp(raw)).toBeNull();
  });

  it("drops a missing or wrong-typed field", () => {
    expect(readPhoneUp({ t: "join", name: "Owls" })).toBeNull();
    expect(readPhoneUp({ t: "join", name: 5, hero: "fox" })).toBeNull();
    expect(readPhoneUp({ t: "back", seat: "3", token: TOKEN, n: 0 })).toBeNull();
    expect(readPhoneUp({ t: "answer", q: "q1", n: 1 })).toBeNull();
    expect(readPhoneUp({ t: "answer", q: "q1", n: 1, given: { type: "open", text: 5 } })).toBeNull();
    expect(readPhoneUp({ t: "answer", q: "q1", n: 1, given: { type: "map", at: [0, 0] } })).toBeNull();
  });

  it("drops out-of-range values: names, answers, digits, lists, seats, numbers, ids, tokens, heroes", () => {
    expect(readPhoneUp({ t: "join", name: "x".repeat(NAME_MAX), hero: "fox" })).not.toBeNull();
    expect(readPhoneUp({ t: "join", name: "x".repeat(NAME_MAX + 1), hero: "fox" })).toBeNull();
    // A name is counted in characters as the player cuts it: 40 flags (4 code units each) fit.
    expect(readPhoneUp({ t: "join", name: "🇧🇬".repeat(NAME_MAX), hero: "fox" })).not.toBeNull();
    const answer = (given: unknown): unknown => readPhoneUp({ t: "answer", q: "q1", n: 1, given });
    expect(answer({ type: "open", text: "x".repeat(ANSWER_TEXT_MAX) })).not.toBeNull();
    expect(answer({ type: "open", text: "x".repeat(ANSWER_TEXT_MAX + 1) })).toBeNull();
    expect(answer({ type: "number", text: "x".repeat(ANSWER_TEXT_MAX + 1) })).toBeNull();
    expect(answer({ type: "digit", digit: 9 })).not.toBeNull();
    for (const digit of [-1, 10, 1.5, Number.NaN]) expect(answer({ type: "digit", digit })).toBeNull();
    expect(answer({ type: "list", items: Array.from({ length: LIST_ITEMS_MAX + 1 }, () => "a") })).toBeNull();
    expect(answer({ type: "choice", picked: Array.from({ length: 9 }, (_, index) => String(index)) })).toBeNull();
    expect(answer({ type: "choice", picked: [""] })).toBeNull();
    for (const seat of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) expect(readPhoneUp({ t: "back", seat, token: TOKEN, n: 0 })).toBeNull();
    for (const n of [-1, 0.5, Number.POSITIVE_INFINITY]) expect(readPhoneUp({ t: "answer", q: "q1", n, given: null })).toBeNull();
    expect(readPhoneUp({ t: "answer", q: "", n: 1, given: null })).toBeNull();
    expect(readPhoneUp({ t: "answer", q: "q".repeat(129), n: 1, given: null })).toBeNull();
    for (const token of [TOKEN.slice(1), `${TOKEN}A`, `${TOKEN.slice(1)}+`, `${TOKEN.slice(1)}=`]) expect(readPhoneUp({ t: "back", seat: 1, token, n: 0 })).toBeNull();
    for (const hero of ["", "Fox", "fox cub", "f".repeat(41), "<b>"]) expect(readPhoneUp({ t: "join", name: "Owls", hero })).toBeNull();
  });
});

describe("readHostUp", () => {
  it("reads each message of the host, keeping an optional field only when it is there", () => {
    expect(readHostUp({ t: "host", key: TOKEN })).toEqual({ t: "host", key: TOKEN });
    expect(readHostUp({ t: "show", n: 1, show: { at: "question", q: QUESTION, clock: { run: true, leftMs: 30_000 } } })).toEqual({ t: "show", n: 1, show: { at: "question", q: QUESTION, clock: { run: true, leftMs: 30_000 } } });
    expect(readHostUp({ t: "seat", n: 4, seat: 2 })).toEqual({ t: "seat", n: 4, seat: 2 });
    expect(readHostUp({ t: "seat", n: 4, seat: 2, remove: true })).toEqual({ t: "seat", n: 4, seat: 2, remove: true });
    expect(readHostUp({ t: "result", n: 5, to: { "1": { q: "q1", right: "Paris", own: null, mark: "wrong", points: 0 } } })).toEqual({ t: "result", n: 5, to: { 1: { q: "q1", right: "Paris", own: null, mark: "wrong", points: 0 } } });
  });

  it("drops a remove that is not true, and a question that is no question", () => {
    expect(readHostUp({ t: "seat", n: 4, seat: 2, remove: false })).toBeNull();
    const show = (q: unknown, clock: unknown = null): unknown => readHostUp({ t: "show", n: 1, show: { at: "question", q, clock } });
    expect(show({ ...QUESTION, no: 11 })).toBeNull();
    expect(show({ ...QUESTION, no: 0 })).toBeNull();
    expect(show({ ...QUESTION, type: "map" })).toBeNull();
    expect(show({ ...QUESTION, options: [] })).toBeNull();
    expect(show({ ...QUESTION, options: Array.from({ length: 9 }, (_, index) => ({ id: String(index), text: "x" })) })).toBeNull();
    expect(show({ ...QUESTION, asks: 0 })).toBeNull();
    expect(show({ ...QUESTION, unit: "u".repeat(21) })).toBeNull();
    expect(show({ ...QUESTION, text: "t".repeat(501) })).toBeNull();
    expect(show(QUESTION, { run: true, leftMs: -1 })).toBeNull();
    expect(show(QUESTION, { run: true, leftMs: ROOM_LIFETIME_MS + 1 })).toBeNull();
    expect(show(QUESTION, { run: "yes", leftMs: 1 })).toBeNull();
    expect(readHostUp({ t: "show", n: 1, show: { at: "stage" } })).toBeNull();
  });

  it("drops a seat map with more than 13 seats or a key that is no seat", () => {
    const result = { q: "q1", right: "Paris", own: null, mark: "wait", points: null };
    expect(readHostUp({ t: "result", n: 1, to: Object.fromEntries(Array.from({ length: MAX_SEATS + 1 }, (_, index) => [String(index + 1), result])) })).toBeNull();
    for (const key of ["0", "01", "-1", "1.5", "a", "1e3"]) expect(readHostUp({ t: "result", n: 1, to: { [key]: result } })).toBeNull();
    expect(readHostUp({ t: "result", n: 1, to: { "1": { ...result, mark: "maybe" } } })).toBeNull();
    expect(readHostUp({ t: "result", n: 1, to: { "1": { ...result, points: Number.NaN } } })).toBeNull();
    expect(readHostUp({ t: "result", n: 1, to: { "1": { ...result, right: "r".repeat(1_001) } } })).toBeNull();
  });
});

describe("readHostDown and readPhoneDown", () => {
  const phonePicture = { v: 1, state: "open", now: 1_000, lang: "bg", name: "Owls", hero: "fox", n: 2, show: { at: "question", q: QUESTION, clock: null }, ends: 31_000 };

  it("read the room's pictures and replies", () => {
    expect(readPhoneDown({ t: "joined", seat: 1, token: TOKEN, picture: phonePicture })).toEqual({ t: "joined", seat: 1, token: TOKEN, picture: phonePicture });
    const own = { q: "q1", given: { type: "choice", picked: ["a"] }, final: false };
    expect(readPhoneDown({ t: "picture", picture: { ...phonePicture, own } })).toEqual({ t: "picture", picture: { ...phonePicture, own } });
    expect(readPhoneDown({ t: "lobby", lang: "de", taken: ["fox"], state: "lobby" })).toEqual({ t: "lobby", lang: "de", taken: ["fox"], state: "lobby" });
    const hostPicture = { v: 1, state: "locked", hostN: 9, now: 5, seats: [{ seat: 1, name: "Owls", hero: "fox", state: "away" }], open: { q: "q1", ends: null, answered: [1] }, frozen: { q: "q1", by: seats(2) } };
    expect(readHostDown({ t: "room", picture: hostPicture })).toEqual({ t: "room", picture: hostPicture });
    expect(readHostDown({ t: "answers", q: "q1", by: seats(MAX_SEATS) })).not.toBeNull();
  });

  it("drop a picture with a wrong language, state, clock or seat", () => {
    expect(readPhoneDown({ t: "picture", picture: { ...phonePicture, lang: "fr" } })).toBeNull();
    expect(readPhoneDown({ t: "picture", picture: { ...phonePicture, state: "paused" } })).toBeNull();
    expect(readPhoneDown({ t: "picture", picture: { ...phonePicture, ends: -1 } })).toBeNull();
    expect(readPhoneDown({ t: "picture", picture: { ...phonePicture, now: 1.5 } })).toBeNull();
    expect(readPhoneDown({ t: "lobby", lang: "de", taken: Array.from({ length: MAX_SEATS + 1 }, () => "fox"), state: "lobby" })).toBeNull();
    expect(readHostDown({ t: "answers", q: "q1", by: seats(MAX_SEATS + 1) })).toBeNull();
    expect(readHostDown({ t: "seat", seat: 1, name: "Owls", hero: "fox", state: "lost" })).toBeNull();
    expect(readHostDown({ t: "bye", why: "busy" })).toBeNull();
  });

  it("returns null, not a throw, for a value whose getters throw", () => {
    const hostile = new Proxy({}, { get: () => { throw new Error("no"); } });
    expect(readHostDown(hostile)).toBeNull();
    expect(readPhoneUp({ t: "join", get name(): string { throw new Error("no"); }, hero: "fox" })).toBeNull();
  });
});

describe("readFrame", () => {
  it("reads a frame of this version and the one before, and nothing older or newer", () => {
    expect(readFrame(frame({ t: "look" }), "phoneUp", PHONE_FRAME_MAX_BYTES)).toEqual({ v: PROTOCOL, message: { t: "look" } });
    expect(readFrame(JSON.stringify({ mark: ONLINE_MARK, v: PROTOCOL - 1, t: "look" }), "phoneUp", PHONE_FRAME_MAX_BYTES)).toEqual({ v: PROTOCOL - 1, message: { t: "look" } });
    for (const v of [PROTOCOL - 2, PROTOCOL + 1, "1", null, 1.5]) expect(readFrame(JSON.stringify({ mark: ONLINE_MARK, v, t: "look" }), "phoneUp", PHONE_FRAME_MAX_BYTES)).toBeNull();
    expect(readFrame(JSON.stringify({ mark: ONLINE_MARK, t: "look" }), "phoneUp", PHONE_FRAME_MAX_BYTES)).toBeNull();
  });

  it("drops a frame without our mark, one that is not JSON and one that is not an object", () => {
    expect(readFrame(JSON.stringify({ mark: "quizzard-channel", v: PROTOCOL, t: "look" }), "phoneUp", PHONE_FRAME_MAX_BYTES)).toBeNull();
    expect(readFrame(JSON.stringify({ v: PROTOCOL, t: "look" }), "phoneUp", PHONE_FRAME_MAX_BYTES)).toBeNull();
    for (const text of ["", "{", "look", "[1]", "null", "1", `"${ONLINE_MARK}"`]) expect(readFrame(text, "phoneUp", PHONE_FRAME_MAX_BYTES)).toBeNull();
  });

  it("drops a frame of the other role's union", () => {
    expect(readFrame(wrapFrame({ t: "host", key: TOKEN }), "phoneUp", PHONE_FRAME_MAX_BYTES)).toBeNull();
    expect(readFrame(wrapFrame({ t: "look" }), "hostUp", HOST_FRAME_MAX_BYTES)).toBeNull();
    expect(readFrame(wrapFrame({ t: "ack", n: 1 }), "phoneDown", Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("measures the size in UTF-8 bytes of the text, before parsing", () => {
    // ASCII padding: one byte per character, so the frame's length is its size.
    const padded = (bytes: number): string => frame({ t: "look", pad: "x".repeat(bytes - frame({ t: "look", pad: "" }).length) });
    expect(padded(PHONE_FRAME_MAX_BYTES)).toHaveLength(PHONE_FRAME_MAX_BYTES);
    expect(readFrame(padded(PHONE_FRAME_MAX_BYTES), "phoneUp", PHONE_FRAME_MAX_BYTES)).toEqual({ v: PROTOCOL, message: { t: "look" } });
    expect(readFrame(padded(PHONE_FRAME_MAX_BYTES + 1), "phoneUp", PHONE_FRAME_MAX_BYTES)).toBeNull();
    expect(readFrame(padded(HOST_FRAME_MAX_BYTES), "phoneUp", HOST_FRAME_MAX_BYTES)).not.toBeNull();
    // 2,040 Cyrillic letters are 2,040 characters but 4,080 bytes: with the envelope, too large for a phone.
    const cyrillic = frame({ t: "look", pad: "ж".repeat(2_040) });
    expect(cyrillic.length).toBeLessThan(PHONE_FRAME_MAX_BYTES);
    expect(readFrame(cyrillic, "phoneUp", PHONE_FRAME_MAX_BYTES)).toBeNull();
    expect(readFrame(cyrillic, "phoneUp", HOST_FRAME_MAX_BYTES)).not.toBeNull();
    // Too large is dropped before parsing: even text that is not JSON.
    expect(readFrame("{".repeat(HOST_FRAME_MAX_BYTES + 1), "hostUp", HOST_FRAME_MAX_BYTES)).toBeNull();
  });
});

describe("wrapFrame", () => {
  it("writes { mark, v, ...message }, in this version unless told the room's", () => {
    expect(JSON.parse(wrapFrame({ t: "saved", q: "q1", n: 3 }))).toEqual({ mark: ONLINE_MARK, v: PROTOCOL, t: "saved", q: "q1", n: 3 });
    expect(JSON.parse(wrapFrame({ t: "leave" }, PROTOCOL - 1))).toEqual({ mark: ONLINE_MARK, v: PROTOCOL - 1, t: "leave" });
  });
});

describe("a screen of several questions (a Golden pyramid's)", () => {
  const asked = (id: string): PhoneQuestion => ({ id, no: 1, of: 4, text: "Name rivers", type: "list", asks: 2 });
  const show = (more: readonly PhoneQuestion[]): unknown => ({ t: "show", n: 1, show: { at: "question", q: asked("p1"), more, clock: null } });

  it("reads a show's `more` of up to three others, each id once and never the first's", () => {
    expect(readHostUp(show([asked("p2"), asked("p3"), asked("p4")]))).toEqual(show([asked("p2"), asked("p3"), asked("p4")]));
    expect(readHostUp(show([asked("p2"), asked("p3"), asked("p4"), asked("p5")]))).toBeNull();
    expect(readHostUp(show([]))).toBeNull();
    expect(readHostUp(show([asked("p2"), asked("p2")]))).toBeNull();
    expect(readHostUp(show([asked("p1")]))).toBeNull();
  });

  it("reads frozen answers with `more` in `answers` and the host's picture, each question once", () => {
    const answers = { t: "answers", q: "p1", by: { 1: { type: "list", items: ["Danube"] } }, more: [{ q: "p2", by: {} }] };
    expect(readHostDown(answers)).toEqual(answers);
    expect(readHostDown({ ...answers, more: [{ q: "p1", by: {} }] })).toBeNull();
    expect(readHostDown({ t: "room", picture: { v: 1, state: "locked", hostN: 2, now: 5, seats: [], frozen: { q: "p1", by: {}, more: [{ q: "p2", by: {} }] } } })).not.toBeNull();
  });

  it("reads a phone's own answers to the other questions in `ownMore`, up to three", () => {
    const own = (q: string) => ({ q, given: null, final: true });
    const picture = (ownMore: readonly unknown[]): unknown => ({ t: "picture", picture: { v: 1, state: "locked", now: 5, lang: "bg", name: "Lions", hero: "duck", n: 1, show: { at: "wait" }, ends: null, own: own("p1"), ownMore } });
    expect(readPhoneDown(picture([own("p2"), own("p3"), own("p4")]))).toEqual(picture([own("p2"), own("p3"), own("p4")]));
    expect(readPhoneDown(picture([own("p2"), own("p3"), own("p4"), own("p5")]))).toBeNull();
  });
});

describe("a choice with several right options", () => {
  const show = (q: Readonly<Record<string, unknown>>): unknown => ({ t: "show", n: 1, show: { at: "question", q, clock: null } });

  it("reads `several: true` on a choice, in the host's show and in a phone's picture", () => {
    const several = { ...QUESTION, several: true };
    expect(readHostUp(show(several))).toEqual(show(several));
    const picture = { t: "picture", picture: { v: 1, state: "open", now: 5, lang: "en", name: "Lions", hero: "duck", n: 0, show: { at: "question", q: several, clock: null }, ends: null } };
    expect(readPhoneDown(picture)).toEqual(picture);
  });

  it("drops `several` that is not true, and on any type but a choice", () => {
    for (const several of [false, "true", 1, null]) expect(readHostUp(show({ ...QUESTION, several }))).toBeNull();
    for (const type of ["trueFalse", "open", "number", "digit", "list"]) expect(readHostUp(show({ id: "q1", no: 1, of: 10, text: "?", type, several: true }))).toBeNull();
  });
});
