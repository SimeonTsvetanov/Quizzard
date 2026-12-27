// A round's answer sheet in the room (docs/online/EARLIER-ANSWERS.md §2.3, §3): every question of a declared round shown
// so far takes answers until the lock with `last`; each lock gathers the whole sheet; the newest running number wins
// wherever an answer is held — also after a drop, a reload, a second socket and an eviction.
import { describe, expect, it } from "vitest";
import { type HostPicture, type RoomRow, hostPictureOf } from "../src/index.ts";
import { connectHost, joinTeam } from "./room-shell.ts";
import { heldIn, omit, question, roundRoom, shown, text } from "./round-room.ts";

const last = (room: ReturnType<typeof roundRoom>, conn = "p1") => room.shell.last(conn);
const rowOf = (room: ReturnType<typeof roundRoom>): RoomRow => {
  const row = room.shell.room.stored.room;
  if (row === null) throw new Error("the room is gone");
  return row;
};
const hostSees = (room: ReturnType<typeof roundRoom>): HostPicture => hostPictureOf(room.shell.room, rowOf(room), room.shell.now);

describe("answering an earlier question of the round", () => {
  it("the room takes a first answer and a change to a question the host has left, and the next lock brings both", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.answer("q1", "Vienna");
    room.host({ t: "lock", q: "q1" });
    room.host({ t: "show", show: shown(2) });
    room.host({ t: "lock", q: "q2" });
    room.host({ t: "show", show: shown(3) });
    const changed = room.answer("q1", "Graz");
    const first = room.answer("q2", "Linz");
    expect(room.shell.sent("p1").slice(-2)).toEqual([{ t: "saved", q: "q1", n: changed }, { t: "saved", q: "q2", n: first }]);
    room.host({ t: "lock", q: "q3" });
    expect(heldIn(room.frozen(), room.seat)).toEqual({ q1: [changed, "Graz"], q2: [first, "Linz"] });
    expect(room.frozen().q).toBe("q3");
  });

  it("the question's clock is only shown: an answer after it is taken; a declared round with a hard clock refuses it", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.shell.now += 60_000;
    const n = room.answer("q1", "slow");
    expect(last(room)).toEqual({ t: "saved", q: "q1", n });
    const hard = roundRoom();
    hard.host({ t: "show", show: omit(shown(1), "soft") });
    hard.shell.now += 60_000;
    expect([hard.answer("q1", "slow"), last(hard)]).toEqual([1, { t: "refused", q: "q1", n: 1, why: "late" }]);
  });

  it("an answer on its way as the host moves on is taken: between the lock and the next show, and after it", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.host({ t: "lock", q: "q1" });
    const between = room.answer("q1", "in flight");
    expect(last(room)).toEqual({ t: "saved", q: "q1", n: between });
    room.host({ t: "show", show: shown(2) });
    expect(room.owns()["q1"]).toEqual({ q: "q1", given: text("in flight"), final: false, n: between });
    room.host({ t: "lock", q: "q2" });
    expect(heldIn(room.frozen(), room.seat)).toEqual({ q1: [between, "in flight"] });
  });

  it("a question not shown yet, or of another round, is refused", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(2) });
    room.answer("q3", "early");
    expect(last(room)).toMatchObject({ t: "refused", why: "late" });
  });

  it("the host hears 'answered' for the question on the screen only", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(2) });
    room.answer("q1", "earlier");
    expect(room.shell.sent("host").some((message) => message.t === "answered")).toBe(false);
    room.answer("q2", "now");
    expect(last(room, "host")).toEqual({ t: "answered", q: "q2", seat: room.seat });
  });

  it("a cleared answer stays cleared: its number reaches the host without an answer", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.answer("q1", "no");
    room.host({ t: "lock", q: "q1" });
    room.host({ t: "show", show: shown(2) });
    const cleared = room.answer("q1", null);
    room.host({ t: "lock", q: "q2" });
    expect(heldIn(room.frozen(), room.seat)).toEqual({ q1: [cleared, null] });
  });
});

describe("the end of the round", () => {
  it("the last lock shuts the sheet: answers are refused late, the phone's own answers are final and stay in its picture", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.answer("q1", "Vienna");
    room.host({ t: "lock", q: "q1" });
    room.host({ t: "show", show: shown(2) });
    room.host({ t: "lock", q: "q2", last: true });
    expect(room.frozen()).toMatchObject({ round: "s1", last: true });
    const n = room.answer("q1", "too late");
    expect(last(room)).toEqual({ t: "refused", q: "q1", n, why: "late" });
    room.host({ t: "show", show: { at: "wait" } });
    expect(room.picture().sheet).toEqual({ round: "s1", shut: true, own: [{ q: "q1", given: text("Vienna"), final: true, n: 1 }] });
    room.host({ t: "show", show: { at: "round", round: { no: 2, of: 2, name: "Next", kind: "standard" } } });
    expect(room.picture().sheet).toBeUndefined();
  });

  it("an answer in flight as the sheet shuts is in the set, or refused — never confirmed and lost", () => {
    const before = roundRoom();
    before.host({ t: "show", show: shown(1) });
    before.answer("q1", "in time");
    before.host({ t: "lock", q: "q1", last: true });
    expect(heldIn(before.frozen(), before.seat)).toEqual({ q1: [1, "in time"] });
    before.answer("q1", "after");
    expect(last(before)).toMatchObject({ t: "refused", why: "late" });
    expect(before.owns()["q1"]).toMatchObject({ given: text("in time"), final: true });
  });

  it("a shut round never opens again: the show stays locked and nothing is taken; the lock sent again gets the same set", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.answer("q1", "Vienna");
    room.host({ t: "lock", q: "q1", last: true });
    const set = room.frozen();
    room.host({ t: "show", show: { at: "wait" } });
    room.host({ t: "show", show: shown(1) });
    expect(rowOf(room).state).toBe("locked");
    room.answer("q1", "again");
    expect(last(room)).toMatchObject({ t: "refused", why: "late" });
    room.host({ t: "lock", q: "q1", last: true });
    expect(room.frozen()).toEqual(set);
  });

  it("another round's key starts an empty sheet, also for the same question ('Start the game again')", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.answer("q1", "first play");
    room.host({ t: "show", show: { at: "wait" } });
    room.host({ t: "show", show: shown(1, { round: "s2" }) });
    expect(room.owns()).toEqual({});
    expect(hostSees(room).open).toMatchObject({ answered: [], round: "s2" });
    room.host({ t: "lock", q: "q1", last: true });
    expect(heldIn(room.frozen(), room.seat)).toEqual({});
    // The same question shown under a new key without anything in between opens anew as well.
    room.host({ t: "show", show: shown(1, { round: "s3" }) });
    expect(rowOf(room)).toMatchObject({ state: "open", frozen: null });
  });
});

describe("the host goes back inside the open round", () => {
  it("the earlier question is on the screen again with each team's answer; the host hears who has answered it", () => {
    const room = roundRoom();
    joinTeam(room.shell, "p2", "Cats", "cat");
    room.host({ t: "show", show: shown(1) });
    room.answer("q1", "Vienna");
    room.host({ t: "lock", q: "q1" });
    room.host({ t: "show", show: shown(2) });
    room.host({ t: "lock", q: "q2" });
    room.host({ t: "show", show: shown(1, { earlier: [question(2)] }) });
    expect(room.picture()).toMatchObject({ state: "open", own: { q: "q1", given: text("Vienna"), final: false, n: 1 } });
    expect(room.shell.sent("host").slice(-2)).toEqual([{ t: "ack", n: 5 }, { t: "answered", q: "q1", seat: room.seat }]);
    room.answer("q1", "Graz");
    expect(last(room, "host")).toMatchObject({ t: "answered" });
    room.host({ t: "lock", q: "q1" });
    expect(heldIn(room.frozen(), room.seat)["q1"]).toEqual([2, "Graz"]);
  });
});

describe("sockets that come and go inside the round", () => {
  it("a phone that reloads gets every answer back and numbers on from its highest, whichever place holds it", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.answer("q1", "Vienna");
    room.host({ t: "lock", q: "q1" });
    room.host({ t: "show", show: shown(2) });
    room.answer("q2", "Linz");
    room.shell.step({ type: "closed", conn: "p1" });
    room.shell.step({ type: "opened", conn: "p1b" });
    room.shell.frame("p1b", { t: "back", seat: room.seat, token: room.token, n: 0 });
    expect(room.picture("p1b").n).toBe(2);
    expect(room.owns("p1b")).toEqual({ q1: { q: "q1", given: text("Vienna"), final: false, n: 1 }, q2: { q: "q2", given: text("Linz"), final: false, n: 2 } });
    room.answer("q1", "Graz", { conn: "p1b", n: 3 });
    room.host({ t: "lock", q: "q2", last: true });
    expect(heldIn(room.frozen(), room.seat)).toEqual({ q1: [3, "Graz"], q2: [2, "Linz"] });
  });

  it("a phone that drops after its answers were gathered costs no row, and still numbers on from the sheet", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.answer("q1", "a");
    room.answer("q1", "b");
    room.host({ t: "lock", q: "q1" });
    room.host({ t: "show", show: shown(2) });
    const writes = room.shell.store.length;
    room.shell.step({ type: "closed", conn: "p1" });
    expect(room.shell.store.slice(writes)).toEqual([]);
    room.shell.step({ type: "opened", conn: "p1b" });
    room.shell.frame("p1b", { t: "back", seat: room.seat, token: room.token, n: 0 });
    expect(room.picture("p1b").n).toBe(2);
  });

  it("two sockets of one team: the second replaces the first and carries its answers; the highest number wins", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(2) });
    room.answer("q1", "from the first");
    room.shell.step({ type: "opened", conn: "p1b" });
    room.shell.frame("p1b", { t: "back", seat: room.seat, token: room.token, n: 0 });
    expect(room.shell.sent("p1").at(-1)).toEqual({ t: "bye", why: "replaced" });
    expect(room.owns("p1b")["q1"]).toMatchObject({ given: text("from the first"), n: 1 });
    room.answer("q1", "from the second", { conn: "p1b", n: 2 });
    room.shell.step({ type: "closed", conn: "p1" });
    room.host({ t: "lock", q: "q2" });
    expect(heldIn(room.frozen(), room.seat)).toEqual({ q1: [2, "from the second"] });
  });

  it("the room restarts between two locks with every socket cut: what was gathered is still there", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.answer("q1", "Vienna");
    room.host({ t: "lock", q: "q1" });
    room.shell.room = { ...room.shell.room, sockets: {} };
    connectHost(room.shell, "host2");
    room.shell.step({ type: "opened", conn: "p1b" });
    room.shell.frame("p1b", { t: "back", seat: room.seat, token: room.token, n: 1 });
    expect(room.owns("p1b")["q1"]).toMatchObject({ given: text("Vienna"), n: 1 });
    expect(heldIn(hostSees(room).frozen ?? { q: "", by: {} }, room.seat)).toEqual({ q1: [1, "Vienna"] });
  });

  it("a team that joins mid-round answers the round's earlier questions", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(3) });
    const late = joinTeam(room.shell, "p2", "Late", "duck");
    expect(room.picture("p2").show).toMatchObject({ earlier: [{ id: "q1" }, { id: "q2" }] });
    room.answer("q1", "me too", { conn: "p2", n: 1 });
    room.host({ t: "lock", q: "q3", last: true });
    expect(heldIn(room.frozen(), late.seat)).toEqual({ q1: [1, "me too"] });
  });

  it("a seat out of play is gathered no more", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(1) });
    room.answer("q1", "Vienna");
    room.host({ t: "lock", q: "q1" });
    room.host({ t: "show", show: shown(2) });
    room.host({ t: "seat", seat: room.seat, remove: true });
    room.host({ t: "lock", q: "q2" });
    expect(heldIn(room.frozen(), room.seat)).toEqual({});
  });
});

describe("a round longer than the questions a show carries", () => {
  it("a question left out of the show is refused, but its answer stays in every set — also one confirmed just before", () => {
    const room = roundRoom();
    room.host({ t: "show", show: shown(2) });
    room.answer("q1", "kept");
    room.host({ t: "lock", q: "q2" });
    const between = room.answer("q1", "just before");
    room.host({ t: "show", show: shown(3, { earlier: [question(2)] }) });
    room.answer("q1", "too far back");
    expect(last(room)).toMatchObject({ t: "refused", q: "q1", why: "late" });
    room.host({ t: "lock", q: "q3" });
    room.host({ t: "show", show: shown(4, { earlier: [question(2), question(3)] }) });
    room.host({ t: "lock", q: "q4", last: true });
    expect(heldIn(room.frozen(), room.seat)).toEqual({ q1: [between, "just before"] });
  });
});

describe("the receipt", () => {
  it("is relayed to each seat's phone and kept nowhere", () => {
    const room = roundRoom();
    const before = JSON.stringify(room.shell.room.stored);
    const receipt = { round: "s1", have: [{ q: "q1", n: 1 }] };
    room.host({ t: "receipt", to: { [room.seat]: receipt, 9: receipt } });
    expect(last(room)).toEqual({ t: "receipt", receipt });
    expect(JSON.stringify(room.shell.room.stored)).toBe(before);
  });
});

describe("a room of before the feature", () => {
  it("a row written by 0.82.1 with a pyramid locked reads and plays on: a set without a round is no sheet", () => {
    const room = roundRoom();
    room.host({ t: "show", show: omit(shown(1, { more: [question(7)] }), "round", "soft") });
    const row: RoomRow = { ...rowOf(room), state: "locked", frozen: { q: "q1", by: { [room.seat]: text("old") }, more: [{ q: "q7", by: {} }] } };
    room.shell.room = { ...room.shell.room, stored: { ...room.shell.room.stored, room: row } };
    room.shell.step({ type: "opened", conn: "p1b" });
    room.shell.frame("p1b", { t: "back", seat: room.seat, token: room.token, n: 0 });
    expect(room.picture("p1b")).toMatchObject({ own: { q: "q1", given: text("old"), final: true }, ownMore: [{ q: "q7", given: null, final: true }] });
    expect(room.picture("p1b").sheet).toBeUndefined();
    room.answer("q1", "no", { conn: "p1b" });
    expect(last(room, "p1b")).toMatchObject({ t: "refused", why: "late" });
    room.host({ t: "show", show: shown(2) });
    expect(rowOf(room)).toMatchObject({ state: "open", frozen: null });
  });
});
