// What the phones should show, read from the host's game, and how it is compared with what the room shows: only a real
// difference is a new `show` frame, so a reconnection replays nothing.
import type { HostPicture } from "@simeonts/quizzard-quiz-online-core";
import { describe, expect, it } from "vitest";
import { type ShownKey, isSameShown, lockOf, phoneQuestionOf, pictureKeyOf, showOf, shownKeyOf } from "../src/host/index.ts";
import { gameOf } from "./quiz.ts";
import { FILE, goTo } from "./two-questions.ts";
import { started, tableOf } from "./walk.ts";

const table = tableOf(FILE);

describe("showOf", () => {
  it("is nothing for a game that is not online", () => {
    expect(showOf(gameOf(FILE, 2), table.quiz)).toBeNull();
  });

  it("follows the game: lobby, wait, the open question with its clock, wait, the end", () => {
    const lobby = table.apply(goTo(table, gameOf(FILE, 2), "teams"), { type: "opened", pin: "123456", joinUrl: "x", lang: "en" });
    expect(showOf(lobby, table.quiz)).toEqual({ at: "lobby" });
    const game = started(table, FILE, ["Owls"]);
    expect(showOf(game, table.quiz)).toEqual({ at: "wait" });
    const q1 = goTo(table, game, "question", "q1");
    const shown = showOf(q1, table.quiz);
    expect(shown).toMatchObject({ at: "question", q: { id: "q1", no: 1, of: 3 } });
    const running = showOf({ ...q1, timer: { ...q1.timer, status: "running", totalMs: 10_000, leftMs: 4_200.4 } }, table.quiz);
    expect(running).toMatchObject({ clock: { run: true, leftMs: 4_200 } });
    expect(showOf({ ...q1, timer: { ...q1.timer, status: "paused", totalMs: 10_000, leftMs: -3 } }, table.quiz)).toMatchObject({ clock: { run: false, leftMs: 0 } });
    expect(showOf({ ...q1, timer: { ...q1.timer, totalMs: 0 } }, table.quiz)).toMatchObject({ clock: null });
    const q2 = table.apply(table.move(q1, { type: "next" }), { type: "frozen", q: "q1", by: {} });
    expect(showOf(q2, table.quiz)).toMatchObject({ at: "question", q: { id: "q2", no: 2 } });
    const answered = table.apply(table.move(q2, { type: "next" }), { type: "frozen", q: "q2", by: {} });
    expect(showOf(answered, table.quiz)).toEqual({ at: "wait" });
    expect(showOf(goTo(table, answered, "final"), table.quiz)).toEqual({ at: "end" });
  });

  it("asks a phone nothing on a question it cannot answer", () => {
    const q3 = goTo(table, started(table, FILE, ["Owls"]), "question", "q3");
    expect(phoneQuestionOf(table.quiz, "q3")).toBeNull();
    expect(phoneQuestionOf(table.quiz, "nope")).toBeNull();
    expect(showOf(q3, table.quiz)).toEqual({ at: "wait" });
  });
});

describe("lockOf", () => {
  it("names the open question once a move off it is held, until the room froze it", () => {
    const q1 = goTo(table, started(table, FILE, ["Owls"]), "question", "q1");
    expect(lockOf(q1)).toBeNull();
    const held = table.move(q1, { type: "next" });
    expect(lockOf(held)).toBe("q1");
    expect(lockOf(table.apply(held, { type: "frozen", q: "q1", by: {} }))).toBeNull();
    expect(lockOf(gameOf(FILE))).toBeNull();
  });
});

describe("the shown key", () => {
  const key = (run: boolean | null, leftMs: number | null, q = "q1"): ShownKey => ({ at: "question", q, run, leftMs });

  it("is read from a show and from a room's picture", () => {
    expect(shownKeyOf({ at: "lobby" })).toEqual({ at: "lobby", q: null, run: null, leftMs: null });
    const question = phoneQuestionOf(table.quiz, "q1");
    if (question === null) throw new Error("q1 is asked");
    expect(shownKeyOf({ at: "question", q: question, clock: { run: true, leftMs: 5 } })).toEqual(key(true, 5));
    expect(shownKeyOf({ at: "question", q: question, clock: null })).toEqual(key(null, null));
    const picture = (state: HostPicture["state"], rest: Partial<HostPicture> = {}): HostPicture => ({ v: 1, state, hostN: 0, now: 0, seats: [], ...rest });
    expect(pictureKeyOf(picture("lobby")).at).toBe("lobby");
    expect(pictureKeyOf(picture("ended")).at).toBe("end");
    expect(pictureKeyOf(picture("idle")).at).toBe("wait");
    expect(pictureKeyOf(picture("open", { open: { q: "q1", ends: 9, answered: [] } }))).toEqual(key(true, null));
    expect(pictureKeyOf(picture("open", { open: { q: "q1", ends: null, answered: [] } }))).toEqual(key(false, null));
    expect(pictureKeyOf(picture("locked", { frozen: { q: "q2", by: {} } }))).toEqual(key(null, null, "q2"));
  });

  it("is the same while a running clock only runs down, or a part is not known", () => {
    expect(isSameShown(key(true, 5_000), key(true, 4_000))).toBe(true);
    expect(isSameShown(key(null, null), key(true, 4_000))).toBe(true);
    expect(isSameShown(key(true, null), key(true, 4_000))).toBe(true);
    expect(isSameShown(key(false, 3_000), key(false, 3_000))).toBe(true);
  });

  it("differs for another place or question, a clock run up, started, paused or set while paused", () => {
    expect(isSameShown(key(true, 5_000), key(true, 5_000, "q2"))).toBe(false);
    expect(isSameShown({ at: "wait", q: null, run: null, leftMs: null }, { at: "end", q: null, run: null, leftMs: null })).toBe(false);
    expect(isSameShown(key(true, 4_000), key(true, 10_000))).toBe(false);
    expect(isSameShown(key(false, 4_000), key(true, 4_000))).toBe(false);
    expect(isSameShown(key(true, 4_000), key(false, 4_000))).toBe(false);
    expect(isSameShown(key(false, 4_000), key(false, 6_000))).toBe(false);
  });
});
