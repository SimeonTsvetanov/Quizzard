// The room's rules by example (ARCHITECTURE §4, §5, §6): creation and expiry, roles and keys, seats and tokens, the
// host's numbered frames, opening, answering, locking, results, the rate limit, bad frames and the version rule.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import {
  BAD_FRAMES_TO_CLOSE,
  FRAME_WINDOW_MS,
  HERO_COUNT,
  type HostIntent,
  MAX_SEATS,
  PHONE_FRAMES_PER_WINDOW,
  PHONE_FRAME_MAX_BYTES,
  PROTOCOL,
  type PhoneQuestion,
  ROOM_AFTER_END_MS,
  ROOM_LIFETIME_MS,
  answerFault,
  rowsWritten,
  utf8Length,
  wrapFrame,
} from "../src/index.ts";
import { KEY, type Shell, connectHost, fakeHash, joinTeam, makeShell } from "./room-shell.ts";

const Q1: PhoneQuestion = { id: "q1", no: 1, of: 2, text: "Capital of France?", type: "open" };
const Q2: PhoneQuestion = { id: "q2", no: 2, of: 2, text: "Pick one", type: "choice", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }] };
const open = (text: string): Given => ({ type: "open", text });

/** Sends the host's moves numbered one after the other. */
function hostSender(shell: Shell, conn = "host"): (intent: HostIntent) => void {
  let n = 0;
  return (intent) => {
    n += 1;
    shell.frame(conn, { ...intent, n });
  };
}

/** A room with a host, two teams and the first question open with 10 s on the clock. */
function playing(): { shell: Shell; send: (intent: HostIntent) => void } {
  const shell = makeShell();
  connectHost(shell);
  joinTeam(shell, "p1", "Lions", "banana-nerd");
  joinTeam(shell, "p2", "Tigers", "cactus-cool");
  const send = hostSender(shell);
  send({ t: "show", show: { at: "question", q: Q1, clock: { run: true, leftMs: 10_000 } } });
  return { shell, send };
}

describe("creation and expiry", () => {
  it("writes the room row and the alarm at its lifetime", () => {
    const shell = makeShell();
    expect(shell.store).toEqual([expect.objectContaining({ op: "putRoom" }), { op: "setAlarm", at: 1_000 + ROOM_LIFETIME_MS }]);
    expect(rowsWritten(shell.store)).toBe(2);
    expect(shell.room.stored.room?.keyHash).toBe(fakeHash(KEY));
  });

  it("ignores a creation in a version it does not speak", () => {
    expect(makeShell({ v: PROTOCOL + 1 }).room.stored.room).toBeNull();
  });

  it("wipes everything once its time is up, on any event, telling every socket", () => {
    const { shell } = playing();
    shell.now = 1_000 + ROOM_LIFETIME_MS;
    const out = shell.step({ type: "opened", conn: "late" });
    expect(out.filter((item) => item.kind === "phone")).toEqual([expect.objectContaining({ message: { t: "bye", why: "expired" } }), expect.objectContaining({ message: { t: "bye", why: "expired" } })]);
    expect(out).toContainEqual({ kind: "host", to: "host", message: { t: "bye", why: "expired" } });
    expect(shell.store.at(-1)).toEqual({ op: "deleteAll", rows: 3, why: "expired" });
    expect(shell.room.stored).toEqual({ room: null, seats: {} });
    expect(Object.keys(shell.room.sockets)).toEqual(["late"]);
  });

  it("wipes at the alarm, and an early alarm sets it again", () => {
    const shell = makeShell();
    shell.step({ type: "alarm" });
    // The room row is written with it: it carries the room's count of rows, the alarm's among them.
    expect(shell.store.slice(-2)).toMatchObject([{ op: "setAlarm", at: 1_000 + ROOM_LIFETIME_MS }, { op: "putRoom", row: { written: 4 } }]);
    shell.now = 1_000 + ROOM_LIFETIME_MS;
    shell.step({ type: "alarm" });
    expect(shell.store.at(-1)).toEqual({ op: "deleteAll", rows: 1, why: "expired" });
  });

  it("a PIN drawn again wipes what it finds", () => {
    const { shell } = playing();
    shell.step({ type: "created", keyHash: "hnew", lang: "bg", v: PROTOCOL });
    expect(shell.store.slice(-3).map((op) => op.op)).toEqual(["deleteAll", "putRoom", "setAlarm"]);
    expect(shell.room.stored.room?.lang).toBe("bg");
    expect(shell.room.stored.seats).toEqual({});
  });

  it("`end` moves the alarm once, thirty minutes on", () => {
    const { shell, send } = playing();
    shell.now = 5_000;
    send({ t: "end" });
    expect(shell.store.at(-1)).toEqual({ op: "setAlarm", at: 5_000 + ROOM_AFTER_END_MS });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { state: "ended", show: { at: "end" } } });
    const writes = shell.store.length;
    send({ t: "end" });
    expect(shell.store.length).toBe(writes);
  });

  it("the host's `close` wipes the room at once", () => {
    const { shell, send } = playing();
    send({ t: "close" });
    expect(shell.last("p1")).toEqual({ t: "bye", why: "ended" });
    expect(shell.closed("host")).toBe(true);
    expect(shell.room.stored.room).toBeNull();
  });
});

describe("roles and the host's key", () => {
  it("a phone asks before joining; no room → `bye none`", () => {
    const shell = makeShell({ lang: "de" });
    shell.step({ type: "opened", conn: "p" });
    shell.frame("p", { t: "look" });
    expect(shell.last("p")).toEqual({ t: "lobby", lang: "de", taken: [], state: "lobby" });
    const empty = makeShell({ created: false });
    empty.step({ type: "opened", conn: "p" });
    empty.frame("p", { t: "look" });
    expect([empty.last("p"), empty.closed("p")]).toEqual([{ t: "bye", why: "none" }, true]);
  });

  it("the host gets the whole picture with the right key, a close with a wrong one, and a second host replaces the first", () => {
    const shell = makeShell();
    connectHost(shell, "h1");
    expect(shell.last("h1")).toMatchObject({ t: "room", picture: { state: "lobby", hostN: 0, seats: [] } });
    shell.step({ type: "opened", conn: "bad" });
    shell.frame("bad", { t: "host", key: "K".repeat(22) });
    expect(shell.out).toContainEqual({ kind: "close", to: "bad", why: "key" });
    connectHost(shell, "h2");
    expect(shell.last("h1")).toEqual({ t: "bye", why: "replaced" });
    expect(shell.last("h2")).toMatchObject({ t: "room" });
  });

  it("a frame of the other role is a bad frame, and so is a host frame before the key is checked", () => {
    const shell = makeShell();
    joinTeam(shell, "p", "Lions", "banana-nerd");
    shell.frame("p", { t: "end", n: 1 });
    expect(shell.room.sockets["p"]?.bad).toBe(1);
  });
});

describe("seats and tokens", () => {
  it("joins with a cleaned, unique name and tells the host; the token is kept only as its hash", () => {
    const shell = makeShell();
    connectHost(shell);
    const one = joinTeam(shell, "p1", "  Lions  ", "banana-nerd");
    const two = joinTeam(shell, "p2", "Lions", "cactus-cool");
    expect([one.seat, two.seat]).toEqual([1, 2]);
    expect(shell.room.stored.seats[2]?.name).toBe("Lions (2)");
    expect(shell.sent("host")).toContainEqual({ t: "seat", seat: 1, name: "Lions", hero: "banana-nerd", state: "in" });
    expect(JSON.stringify(shell.room)).not.toContain(one.token);
    expect(rowsWritten(shell.store)).toBe(4);
  });

  it("refuses a taken hero to every join, the last seat's too: at least as many heroes as seats (13 for 12 since 2026-12-19), so no two teams share one", () => {
    expect(HERO_COUNT).toBeGreaterThanOrEqual(MAX_SEATS);
    const shell = makeShell();
    joinTeam(shell, "p1", "A", "hero-1");
    shell.step({ type: "opened", conn: "p2" });
    shell.frame("p2", { t: "join", name: "B", hero: "hero-1" });
    expect(shell.last("p2")).toEqual({ t: "lobby", lang: "en", taken: ["hero-1"], state: "lobby" });
    for (let index = 2; index < MAX_SEATS; index += 1) joinTeam(shell, `x${String(index)}`, "X", `hero-${String(index)}`);
    shell.step({ type: "opened", conn: "last" });
    shell.frame("last", { t: "join", name: "Y", hero: "hero-1" });
    expect(shell.last("last")).toMatchObject({ t: "lobby", taken: Array.from({ length: MAX_SEATS - 1 }, (_, index) => `hero-${String(index + 1)}`) });
    expect(joinTeam(shell, "last", "Y", `hero-${String(MAX_SEATS)}`).seat).toBe(MAX_SEATS);
  });

  it("a full room says `bye busy`; an ended room `bye ended`; a late join is allowed (B7)", () => {
    const shell = makeShell();
    connectHost(shell);
    const send = hostSender(shell);
    send({ t: "show", show: { at: "wait" } });
    for (let index = 1; index <= MAX_SEATS; index += 1) joinTeam(shell, `p${String(index)}`, "T", `h-${String(index)}`);
    shell.step({ type: "opened", conn: "extra" });
    shell.frame("extra", { t: "join", name: "T", hero: "h-x" });
    expect([shell.last("extra"), shell.closed("extra")]).toEqual([{ t: "bye", why: "busy" }, true]);
    send({ t: "end" });
    shell.step({ type: "opened", conn: "after" });
    shell.frame("after", { t: "join", name: "T", hero: "h-y" });
    expect(shell.last("after")).toEqual({ t: "bye", why: "ended" });
  });

  it("`back` with a live token replaces the older socket and keeps its confirmed answer; a wrong token is refused", () => {
    const { shell } = playing();
    const seat = shell.room.stored.seats[1];
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: open("Paris") });
    shell.step({ type: "opened", conn: "p1b" });
    const token = shell.tokens[0] ?? "";
    shell.frame("p1b", { t: "back", seat: seat?.seat ?? 0, token, n: 1 });
    expect(shell.last("p1")).toEqual({ t: "bye", why: "replaced" });
    expect(shell.last("p1b")).toMatchObject({ t: "picture", picture: { n: 1, own: { q: "q1", given: open("Paris"), final: false } } });
    expect(shell.sent("host").filter((message) => message.t === "seat" && message.state === "away")).toEqual([]);
    shell.step({ type: "opened", conn: "thief" });
    shell.frame("thief", { t: "back", seat: 1, token: "T".repeat(22), n: 0 });
    expect(shell.last("thief")).toEqual({ t: "bye", why: "none" });
    shell.step({ type: "opened", conn: "nobody" });
    shell.frame("nobody", { t: "back", seat: 9, token, n: 0 });
    expect(shell.last("nobody")).toEqual({ t: "bye", why: "none" });
  });

  it("`back` on a new socket tells the host the seat is in, even when it replaces a live one, so the host re-sends its result", () => {
    const { shell } = playing();
    shell.step({ type: "opened", conn: "p1b" });
    shell.frame("p1b", { t: "back", seat: 1, token: shell.tokens[0] ?? "", n: 0 });
    expect(shell.last("host")).toEqual({ t: "seat", seat: 1, name: "Lions", hero: "banana-nerd", state: "in" });
  });

  it("a removed seat's phone is told, its answer no longer counts, and its token is dead", () => {
    const { shell, send } = playing();
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: open("Paris") });
    send({ t: "seat", seat: 1, remove: true });
    expect([shell.last("p1"), shell.closed("p1")]).toEqual([{ t: "bye", why: "removed" }, true]);
    expect(shell.sent("host")).toContainEqual({ t: "seat", seat: 1, name: "Lions", hero: "banana-nerd", state: "gone" });
    send({ t: "lock", q: "q1" });
    expect(shell.sent("host")).toContainEqual({ t: "answers", q: "q1", by: {} });
    shell.step({ type: "opened", conn: "again" });
    shell.frame("again", { t: "back", seat: 1, token: shell.tokens[0] ?? "", n: 1 });
    expect(shell.last("again")).toEqual({ t: "bye", why: "removed" });
    expect(joinTeam(shell, "new", "Lions", "banana-nerd").seat).toBe(3);
  });

  it("`edit` changes name and hero in the lobby only; the host renames", () => {
    const shell = makeShell();
    connectHost(shell);
    joinTeam(shell, "p1", "Lions", "banana-nerd");
    shell.frame("p1", { t: "edit", name: "Bears", hero: "cactus-cool" });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { name: "Bears", hero: "cactus-cool" } });
    expect(shell.last("host")).toEqual({ t: "seat", seat: 1, name: "Bears", hero: "cactus-cool", state: "in" });
    const send = hostSender(shell);
    send({ t: "seat", seat: 1, name: "Wolves" });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { name: "Wolves" } });
    send({ t: "show", show: { at: "wait" } });
    shell.frame("p1", { t: "edit", name: "Late", hero: "x" });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { name: "Wolves", hero: "cactus-cool" } });
  });

  it("`leave` empties the seat and closes the socket", () => {
    const { shell } = playing();
    shell.frame("p2", { t: "leave" });
    expect(shell.out).toContainEqual({ kind: "close", to: "p2", why: "left" });
    expect(shell.room.stored.seats[2]).toMatchObject({ gone: true, name: "", tokenHash: "" });
  });
});

describe("the host's numbered frames", () => {
  it("applies `hostN + 1` with an `ack`; any other number gets the whole picture", () => {
    const shell = makeShell();
    connectHost(shell);
    shell.frame("host", { t: "show", n: 1, show: { at: "wait" } });
    expect(shell.last("host")).toEqual({ t: "ack", n: 1 });
    shell.frame("host", { t: "show", n: 3, show: { at: "end" } });
    expect(shell.last("host")).toMatchObject({ t: "room", picture: { hostN: 1, state: "idle" } });
    shell.frame("host", { t: "show", n: 1, show: { at: "end" } });
    expect(shell.last("host")).toMatchObject({ t: "room", picture: { hostN: 1 } });
  });

  it("a frame that writes nothing keeps its number on the socket, written when the host's socket closes", () => {
    const { shell } = playing();
    shell.frame("host", { t: "result", n: 2, to: {} });
    expect(shell.room.stored.room?.hostN).toBe(1);
    shell.step({ type: "closed", conn: "host" });
    expect(shell.room.stored.room?.hostN).toBe(2);
    connectHost(shell, "host2");
    expect(shell.last("host2")).toMatchObject({ t: "room", picture: { hostN: 2 } });
  });

  it("`show` stamps the deadline from the host's clock; a paused clock has none; the same question keeps its answers", () => {
    const { shell, send } = playing();
    expect(shell.room.stored.room).toMatchObject({ state: "open", ends: 11_000, opening: 1 });
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: open("Paris") });
    shell.now = 2_000;
    send({ t: "show", show: { at: "question", q: Q1, clock: { run: false, leftMs: 9_000 } } });
    expect(shell.room.stored.room).toMatchObject({ state: "open", ends: null, opening: 1 });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { own: { given: open("Paris") } } });
    send({ t: "show", show: { at: "wait" } });
    send({ t: "show", show: { at: "question", q: Q1, clock: null } });
    expect(shell.room.stored.room).toMatchObject({ opening: 2 });
    expect(shell.last("p1")).not.toHaveProperty("picture.own");
  });

  it("the screens around the questions leave the room idle; a break's running clock gets its deadline too", () => {
    const { shell, send } = playing();
    shell.now = 3_000;
    send({ t: "show", show: { at: "break", clock: { run: true, leftMs: 600_000 } } });
    expect(shell.room.stored.room).toMatchObject({ state: "idle", ends: 603_000 });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { state: "idle", ends: 603_000, show: { at: "break" } } });
    send({ t: "show", show: { at: "break", clock: { run: false, leftMs: 590_000 } } });
    expect(shell.room.stored.room).toMatchObject({ state: "idle", ends: null });
    const round = { no: 1, of: 2, name: "Capitals", kind: "standard" };
    send({ t: "show", show: { at: "score", round, teams: [{ seat: 1, name: "Lions", hero: "banana-nerd", total: 3, place: 1, round: 3 }] } });
    expect(shell.last("p2")).toMatchObject({ t: "picture", picture: { state: "idle", ends: null, show: { at: "score", round } } });
  });

  it("`end` keeps the podium's standings the host showed", () => {
    const { shell, send } = playing();
    const teams = [{ seat: 1, name: "Lions", hero: "banana-nerd", total: 3, place: 1 }];
    send({ t: "show", show: { at: "end", teams } });
    send({ t: "end" });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { state: "ended", show: { at: "end", teams } } });
  });

  it("relays results to each seat and stores none", () => {
    const { shell, send } = playing();
    const writes = shell.store.length;
    const result = { q: "q1", right: "Paris", own: null, mark: "wrong", points: 0 } as const;
    send({ t: "result", to: { 2: result, 9: result } });
    expect(shell.last("p2")).toEqual({ t: "result", result });
    expect(shell.sent("p1").some((message) => message.t === "result")).toBe(false);
    expect(shell.store.length).toBe(writes);
    expect(JSON.stringify(shell.room)).not.toContain("Paris");
  });
});

describe("answers and the lock", () => {
  it("saves an answer above the seat's running number and tells the host once", () => {
    const { shell } = playing();
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: open("Paris") });
    shell.frame("p1", { t: "answer", q: "q1", n: 2, given: open("Rome") });
    shell.frame("p1", { t: "answer", q: "q1", n: 2, given: open("Oslo") });
    expect(shell.sent("p1").slice(-2)).toEqual([{ t: "saved", q: "q1", n: 1 }, { t: "saved", q: "q1", n: 2 }]);
    expect(shell.sent("host").filter((message) => message.t === "answered")).toEqual([{ t: "answered", q: "q1", seat: 1 }]);
    expect(shell.store.filter((op) => op.op === "putSeat")).toHaveLength(2);
  });

  it("refuses late answers: after the deadline, another question, or a closed room", () => {
    const { shell, send } = playing();
    shell.now = 11_000;
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: open("in time") });
    shell.now = 11_001;
    shell.frame("p1", { t: "answer", q: "q1", n: 2, given: open("late") });
    shell.frame("p1", { t: "answer", q: "q9", n: 3, given: open("other") });
    expect(shell.sent("p1").slice(-3)).toEqual([{ t: "saved", q: "q1", n: 1 }, { t: "refused", q: "q1", n: 2, why: "late" }, { t: "refused", q: "q9", n: 3, why: "late" }]);
    send({ t: "lock", q: "q1" });
    shell.frame("p2", { t: "answer", q: "q1", n: 1, given: open("after the lock") });
    expect(shell.last("p2")).toEqual({ t: "refused", q: "q1", n: 1, why: "late" });
    expect(shell.room.stored.room?.frozen).toEqual({ q: "q1", by: { 1: open("in time") } });
  });

  it("refuses an answer of the wrong shape or too large to carry", () => {
    const { shell, send } = playing();
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: { type: "digit", digit: 3 } });
    expect(shell.last("p1")).toEqual({ t: "refused", q: "q1", n: 1, why: "shape" });
    const list: PhoneQuestion = { id: "q3", no: 2, of: 2, text: "Four", type: "list", asks: 4 };
    send({ t: "show", show: { at: "question", q: list, clock: null } });
    const given = largeList(list);
    shell.frame("p1", { t: "answer", q: "q3", n: 2, given });
    expect(shell.last("p1")).toEqual({ t: "refused", q: "q3", n: 2, why: "size" });
    send({ t: "show", show: { at: "question", q: Q2, clock: null } });
    shell.frame("p1", { t: "answer", q: "q2", n: 3, given: { type: "choice", picked: ["z"] } });
    shell.frame("p1", { t: "answer", q: "q2", n: 4, given: { type: "choice", picked: ["b"] } });
    expect(shell.sent("p1").slice(-2)).toEqual([{ t: "refused", q: "q2", n: 3, why: "shape" }, { t: "saved", q: "q2", n: 4 }]);
  });

  it("freezes confirmed answers from sockets and from seats saved at close, leaving out cleared ones", () => {
    const { shell, send } = playing();
    joinTeam(shell, "p3", "Bears", "hero-3");
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: open("Paris") });
    shell.frame("p2", { t: "answer", q: "q1", n: 1, given: open("Lyon") });
    shell.frame("p3", { t: "answer", q: "q1", n: 1, given: null });
    const before = rowsWritten(shell.store);
    shell.step({ type: "closed", conn: "p2" });
    expect(rowsWritten(shell.store) - before).toBe(1);
    expect(shell.last("host")).toEqual({ t: "seat", seat: 2, name: "Tigers", hero: "cactus-cool", state: "away" });
    send({ t: "lock", q: "q1" });
    expect(shell.sent("host")).toContainEqual({ t: "answers", q: "q1", by: { 1: open("Paris"), 2: open("Lyon") } });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { state: "locked", own: { q: "q1", given: open("Paris"), final: true } } });
    expect(shell.last("p3")).toMatchObject({ t: "picture", picture: { own: { q: "q1", given: null, final: true } } });
    const writes = shell.store.length;
    send({ t: "lock", q: "q1" });
    expect(shell.store.length).toBe(writes);
    expect(shell.last("host")).toEqual({ t: "ack", n: 3 });
    expect(shell.sent("host").filter((message) => message.t === "answers")).toHaveLength(2);
  });

  it("a socket closing with no answer to the open question, or after the lock, writes nothing", () => {
    const { shell, send } = playing();
    const before = rowsWritten(shell.store);
    shell.step({ type: "closed", conn: "p2" });
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: open("Paris") });
    send({ t: "lock", q: "q1" });
    const locked = rowsWritten(shell.store);
    shell.step({ type: "closed", conn: "p1" });
    expect([locked - before, rowsWritten(shell.store) - locked]).toEqual([1, 0]);
  });
});

describe("limits per socket", () => {
  it(`closes a phone socket after ${String(PHONE_FRAMES_PER_WINDOW)} frames in ${String(FRAME_WINDOW_MS)} ms`, () => {
    const shell = makeShell();
    shell.step({ type: "opened", conn: "p" });
    for (let index = 0; index < PHONE_FRAMES_PER_WINDOW; index += 1) shell.frame("p", { t: "look" });
    expect(shell.closed("p")).toBe(false);
    shell.now += FRAME_WINDOW_MS;
    for (let index = 0; index < PHONE_FRAMES_PER_WINDOW; index += 1) shell.frame("p", { t: "look" });
    expect(shell.closed("p")).toBe(false);
    shell.frame("p", { t: "look" });
    expect(shell.out).toContainEqual({ kind: "close", to: "p", why: "rate" });
  });

  it(`closes a socket after ${String(BAD_FRAMES_TO_CLOSE)} bad frames in a row; a good one starts the count again`, () => {
    const shell = makeShell();
    shell.step({ type: "opened", conn: "p" });
    for (let index = 1; index < BAD_FRAMES_TO_CLOSE; index += 1) shell.step({ type: "frame", conn: "p", text: "nonsense" });
    shell.frame("p", { t: "look" });
    for (let index = 1; index < BAD_FRAMES_TO_CLOSE; index += 1) shell.step({ type: "frame", conn: "p", text: "{}" });
    expect(shell.closed("p")).toBe(false);
    shell.step({ type: "frame", conn: "p", text: wrapFrame({ t: "look" }).padEnd(5_000, " ") });
    expect(shell.out).toContainEqual({ kind: "close", to: "p", why: "bad" });
  });

  it("frames of unknown sockets are ignored", () => {
    const shell = makeShell();
    expect(shell.frame("ghost", { t: "look" })).toEqual([]);
    expect(shell.step({ type: "closed", conn: "ghost" })).toEqual([]);
  });
});

describe("the version rule (B5)", () => {
  it("a phone or host the room cannot read hears `bye version` in the room's version; the previous version is read", () => {
    const shell = makeShell();
    shell.step({ type: "opened", conn: "old" });
    shell.frame("old", { t: "look" }, PROTOCOL - 2);
    expect([shell.last("old"), shell.closed("old")]).toEqual([{ t: "bye", why: "version" }, true]);
    shell.step({ type: "opened", conn: "new-host" });
    shell.frame("new-host", { t: "host", key: KEY }, PROTOCOL + 1);
    expect(shell.out).toContainEqual({ kind: "host", to: "new-host", message: { t: "bye", why: "version" } });
    shell.step({ type: "opened", conn: "prev" });
    shell.frame("prev", { t: "look" }, PROTOCOL - 1);
    expect(shell.last("prev")).toMatchObject({ t: "lobby" });
  });
});

/** A four-item list answer whose frame fits with a small running number but not with the largest one. */
function largeList(question: PhoneQuestion): Given {
  for (let emoji = 0; emoji <= 300; emoji += 1) {
    for (let extra = 0; extra < 4; extra += 1) {
      const items = ["😀".repeat(300), "😀".repeat(300), "😀".repeat(300), "😀".repeat(emoji) + "a".repeat(extra)];
      const given: Given = { type: "list", items };
      const fits = utf8Length(wrapFrame({ t: "answer", q: question.id, n: 2, given })) <= PHONE_FRAME_MAX_BYTES;
      if (fits && answerFault(question, given) === "size") return given;
    }
  }
  throw new Error("no list of that size");
}
