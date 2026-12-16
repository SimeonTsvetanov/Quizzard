// The lock of a question as the session sends it (code review of the host side, findings 1 and 5): after "Start the game
// again" the same question is locked again; a lock the room does not answer is sent again once, together with the show,
// after LOCK_WAIT_MS, and after as long again the host is told (the banner's "Try again" sends both once more); an empty
// set of answers for the locking question is "no answers" and the held move runs. Every timer goes with the lock.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCK_WAIT_MS, onlineOf } from "../src/host/index.ts";
import { FakeRoom } from "./fake-room.ts";
import { jumpTo, questionOnShow, startedRoom } from "./session-kit.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("the lock after 'Start the game again'", () => {
  it("is sent again for the same question, and the game moves on with its answers", async () => {
    const made = await startedRoom();
    const { room, player } = made;
    jumpTo(made, "question", "q1");
    room.phone("p1", { t: "answer", q: "q1", n: 1, given: { type: "open", text: "Paris" } });
    player.dispatch({ type: "next" });
    room.settle();
    expect(questionOnShow(player.getState())).toBe("q2");
    player.dispatch({ type: "restart" });
    room.settle();
    jumpTo(made, "question", "q1");
    expect(onlineOf(player.getState())?.phase).toBe("open");
    room.phone("p1", { t: "answer", q: "q1", n: 2, given: { type: "open", text: "Lyon" } });
    room.settle();
    player.dispatch({ type: "next" });
    room.settle();
    expect(room.sent("lock").map((frame) => frame.q)).toEqual(["q1", "q1"]);
    expect(questionOnShow(player.getState())).toBe("q2");
    expect(onlineOf(player.getState())?.phase).not.toBe("locking");
  });
});

/** A room that never applies a lock, a game held on q1's lock, and the session's word of a stall. */
async function heldOnLock() {
  const room = new FakeRoom();
  room.losesLocks = true;
  const made = await startedRoom(room);
  const stalls: boolean[] = [];
  made.session.onStall((isStalled) => { stalls.push(isStalled); });
  jumpTo(made, "question", "q1");
  made.player.dispatch({ type: "next" });
  room.settle();
  return { ...made, stalls };
}

describe("a lock the room does not answer", () => {
  it("is sent again once with the show, then the host is told; Try again sends both again; the answers end it all", async () => {
    const { room, player, session, stalls } = await heldOnLock();
    const timers = vi.getTimerCount();
    expect(room.sent("lock")).toHaveLength(1);
    const shows = room.sent("show").length;
    vi.advanceTimersByTime(LOCK_WAIT_MS - 1);
    room.settle();
    expect(room.sent("lock")).toHaveLength(1);
    vi.advanceTimersByTime(1);
    room.settle();
    expect(room.sent("lock").map((frame) => frame.q)).toEqual(["q1", "q1"]);
    expect(room.sent("show")).toHaveLength(shows + 1);
    expect(stalls).toEqual([]);
    vi.advanceTimersByTime(LOCK_WAIT_MS);
    room.settle();
    expect(stalls).toEqual([true]);
    expect(room.sent("lock")).toHaveLength(2);
    session.retry();
    room.settle();
    expect(room.sent("lock")).toHaveLength(3);
    expect(room.sent("show")).toHaveLength(shows + 2);
    expect(stalls).toEqual([true, false]);
    // The room answers what it could not apply with an empty set: no team answered, the held Next runs.
    room.toHost({ t: "answers", q: "q1", by: {} });
    room.settle();
    expect(questionOnShow(player.getState())).toBe("q2");
    expect(onlineOf(player.getState())?.phase).toBe("open");
    expect(vi.getTimerCount()).toBeLessThan(timers);
    vi.advanceTimersByTime(LOCK_WAIT_MS * 3);
    room.settle();
    expect(room.sent("lock")).toHaveLength(3);
    expect(stalls).toEqual([true, false]);
  });

  it("takes another question's answers (a late or repeated lock's) neither for the waiting one nor as the end of the wait", async () => {
    const made = await heldOnLock();
    const { room, player, owls } = made;
    room.phone("p1", { t: "answer", q: "q1", n: 1, given: { type: "open", text: "Lyon" } });
    room.settle();
    // A room already locked on another question answers any lock with the set it froze (here q2's, not asked yet).
    room.toHost({ t: "answers", q: "q2", by: { 1: { type: "open", text: "Rome" } } });
    room.settle();
    const held = onlineOf(player.getState());
    expect(questionOnShow(player.getState())).toBe("q1");
    expect(held?.phase).toBe("locking");
    expect(held?.sheets[owls]?.answers["q1"]).toBeUndefined();
    expect(held?.sheets[owls]?.answers["q2"]).toBeUndefined();
    // Still waiting for q1: its show and lock go out again, and the room's q1 answers end the wait.
    vi.advanceTimersByTime(LOCK_WAIT_MS);
    room.settle();
    expect(room.sent("lock").map((frame) => frame.q)).toEqual(["q1", "q1"]);
    room.losesLocks = false;
    vi.advanceTimersByTime(LOCK_WAIT_MS);
    made.session.retry();
    room.settle();
    expect(questionOnShow(player.getState())).toBe("q2");
    expect(onlineOf(player.getState())?.sheets[owls]?.answers["q1"]).toEqual({ type: "open", text: "Lyon" });
    expect(made.stalls).toEqual([true, false]);
  });

  it("stops waiting when the link goes away, and when the session is detached", async () => {
    const { room, detach, stalls } = await heldOnLock();
    vi.advanceTimersByTime(LOCK_WAIT_MS * 2);
    expect(stalls).toEqual([true]);
    room.reset();
    expect(stalls).toEqual([true, false]);
    detach();
    const locks = room.sent("lock").length;
    vi.advanceTimersByTime(LOCK_WAIT_MS * 4);
    room.settle();
    expect(room.sent("lock")).toHaveLength(locks);
    expect(vi.getTimerCount()).toBe(0);
  });
});
