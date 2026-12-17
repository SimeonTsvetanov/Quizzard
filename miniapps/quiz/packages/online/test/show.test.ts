// What the phones should show, read from the host's game, and how it is compared with what the room shows: only a real
// difference is a new `show` frame, so a reconnection replays nothing.
import type { HostPicture } from "@simeonts/quizzard-quiz-online-core";
import { describe, expect, it } from "vitest";
import { type ShownKey, isSameShown, lockOf, phoneQuestionOf, pictureKeyOf, resultsOf, showOf, shownKeyOf } from "../src/host/index.ts";
import { MARK_FILE, atReveal } from "./marking-quiz.ts";
import { gameOf, quizFile } from "./quiz.ts";
import { FILE, LABELS, ROUNDS, goTo } from "./two-questions.ts";
import { started, tableOf } from "./walk.ts";

const table = tableOf(FILE);

describe("showOf", () => {
  it("is nothing for a game that is not online", () => {
    expect(showOf(gameOf(FILE, 2), table.quiz)).toBeNull();
  });

  it("follows the game: lobby, the round, the open question with its clock, Answers, the end with the standings", () => {
    const lobby = table.apply(goTo(table, gameOf(FILE, 2), "teams"), { type: "opened", pin: "123456", joinUrl: "x", lang: "en" });
    expect(showOf(lobby, table.quiz)).toEqual({ at: "lobby" });
    const game = started(table, FILE, ["Owls"]);
    expect(showOf(game, table.quiz)).toEqual({ at: "round", round: R1 });
    const q1 = goTo(table, game, "question", "q1");
    const shown = showOf(q1, table.quiz);
    // Its number in its own round, of the round's two questions: the quiz has three.
    expect(shown).toMatchObject({ at: "question", q: { id: "q1", no: 1, of: 2 } });
    const running = showOf({ ...q1, timer: { ...q1.timer, status: "running", totalMs: 10_000, leftMs: 4_200.4 } }, table.quiz);
    expect(running).toMatchObject({ clock: { run: true, leftMs: 4_200 } });
    expect(showOf({ ...q1, timer: { ...q1.timer, status: "paused", totalMs: 10_000, leftMs: -3 } }, table.quiz)).toMatchObject({ clock: { run: false, leftMs: 0 } });
    expect(showOf({ ...q1, timer: { ...q1.timer, totalMs: 0 } }, table.quiz)).toMatchObject({ clock: null });
    const q2 = table.apply(table.move(q1, { type: "next" }), { type: "frozen", q: "q1", by: {} });
    expect(showOf(q2, table.quiz)).toMatchObject({ at: "question", q: { id: "q2", no: 2, of: 2 } });
    const answered = table.apply(table.move(q2, { type: "next" }), { type: "frozen", q: "q2", by: {} });
    expect(showOf(answered, table.quiz)).toEqual({ at: "answers", round: R1, next: R2 });
    expect(showOf(goTo(table, answered, "final"), table.quiz)).toEqual({ at: "end", teams: [{ seat: 1, name: "Owls", hero: "wizard", total: 0, place: 1 }] });
  });

  it("shows a question no phone answers as a task, with its words and time", () => {
    const q3 = goTo(table, started(table, FILE, ["Owls"]), "question", "q3");
    expect(phoneQuestionOf(table.quiz, "q3")).toBeNull();
    expect(phoneQuestionOf(table.quiz, "nope")).toBeNull();
    // The quiz's third question is the first and only one of its round.
    expect(showOf(q3, table.quiz)).toEqual({ at: "task", q: { id: "q3", no: 1, of: 1, text: "?" }, clock: { run: false, leftMs: 10_000 } });
    expect(showOf(table.move(q3, { type: "timerStart" }), table.quiz)).toMatchObject({ at: "task", clock: { run: true } });
    expect(showOf({ ...q3, timer: { ...q3.timer, status: "paused" } }, table.quiz)).toMatchObject({ at: "task", paused: true, clock: { run: false } });
  });
});

/** Round 1 of the two-question quiz as a phone sees it. */
describe("a quiz with tiebreak questions", () => {
  const withTiebreak = tableOf(quizFile([...ROUNDS, { id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions: [{ id: "tq", kind: "text", prompt: "?", answer: { type: "number", value: 7 } }] }]));

  it("counts a question in its own round: \"Question 1 of 2\", never of the quiz's 3 or 4", () => {
    expect(phoneQuestionOf(withTiebreak.quiz, "q1")).toMatchObject({ no: 1, of: 2 });
    expect(phoneQuestionOf(withTiebreak.quiz, "q2")).toMatchObject({ no: 2, of: 2 });
  });

  it("a tiebreak question is counted in the tiebreak alone, its number within its count (the room refuses a question past it)", () => {
    expect(phoneQuestionOf(withTiebreak.quiz, "tq")).toMatchObject({ no: 1, of: 1 });
  });
});

describe("a question's number on the phones (Moni 2026-12-17)", () => {
  // r1: q1–q3; r2 (a Golden pyramid): p1–p4; r3 (a Safe): s1, s2.
  const marks = tableOf(MARK_FILE);

  it("is its place in its round, of the round's questions, as the big screen shows: a round's first question is 1 again", () => {
    const places = ["q1", "q3", "p1", "p4", "s1", "s2"].map((id) => {
      const asked = phoneQuestionOf(marks.quiz, id);
      return [id, asked?.no, asked?.of];
    });
    expect(places).toEqual([["q1", 1, 3], ["q3", 3, 3], ["p1", 1, 4], ["p4", 4, 4], ["s1", 1, 2], ["s2", 2, 2]]);
  });

  it("is the same on the open question and on its answer; a result keeps the number in the quiz", () => {
    const game = started(marks, MARK_FILE, ["Owls"]);
    expect(showOf(goTo(marks, game, "question", "s1"), marks.quiz)).toMatchObject({ at: "question", q: { id: "s1", no: 1, of: 2 } });
    expect(showOf(goTo(marks, game, "answer", "s2"), marks.quiz, { labels: LABELS })).toEqual({ at: "answer", q: { id: "s2", no: 2, of: 2, text: "Second digit?" }, right: "3" });
    // s1 is the quiz's eighth question: the phone's score list takes the round's first number off it (stage.ts).
    const revealed = atReveal(marks, ["Owls"], { s1: { 1: { type: "digit", digit: 7 } } }, "s1");
    expect(resultsOf(revealed, { quiz: marks.quiz, labels: LABELS }).get("s1")?.[1]).toMatchObject({ q: "s1", no: 8, mark: "right" });
    expect(showOf(goTo(marks, revealed, "score", "r3"), marks.quiz)).toMatchObject({ at: "score", round: { no: 3, from: 8, to: 9 } });
  });
});

const R1 = { no: 1, of: 2, name: "r1", kind: "standard", from: 1, to: 2 };
/** Round 2 (a laugh round). */
const R2 = { no: 2, of: 2, name: "r2", kind: "laugh", from: 3, to: 3 };

describe("showOf mirrors every screen of the stage (Moni 2026-12-16)", () => {
  const game = started(table, FILE, ["Owls", "Bats"]);

  it("a round's opening, Answers, each answer with its right answer as text, then the points and the board", () => {
    expect(showOf(goTo(table, game, "rules", "r1"), table.quiz)).toEqual({ at: "round", round: R1 });
    expect(showOf(goTo(table, game, "answers", "r1"), table.quiz)).toEqual({ at: "answers", round: R1, next: R2 });
    const answer = goTo(table, game, "answer", "q2");
    expect(showOf(answer, table.quiz, { labels: LABELS })).toEqual({ at: "answer", q: { id: "q2", no: 2, of: 2, text: "?" }, right: "True" });
    // Without the words of "True" and "False" the answer is not put in words: the phone waits.
    expect(showOf(answer, table.quiz)).toEqual({ at: "wait" });
    const owls = game.teams[0]?.id ?? "";
    const scored = table.move(goTo(table, game, "score", "r1"), { type: "setScore", roundId: "r1", teamId: owls, value: 3 });
    expect(showOf(scored, table.quiz)).toEqual({
      at: "score", round: R1, next: R2,
      teams: [{ seat: 1, name: "Owls", hero: "wizard", total: 3, place: 1, round: 3 }, { seat: 2, name: "Bats", hero: "wizard", total: 0, place: 2, round: 0 }],
    });
    expect(showOf(goTo(table, scored, "board", "r2"), table.quiz)).toEqual({
      at: "board", round: R2,
      teams: [{ seat: 1, name: "Owls", hero: "wizard", total: 3, place: 1, round: 0 }, { seat: 2, name: "Bats", hero: "wizard", total: 0, place: 2, round: 0 }],
    });
  });

  it("the black screen and a break cover a screen without an open question; an open question only says it is paused", () => {
    const rules = goTo(table, game, "rules", "r1");
    expect(showOf(table.move(rules, { type: "black" }), table.quiz)).toEqual({ at: "black" });
    const resting = table.move(rules, { type: "break", minutes: 5 });
    expect(showOf(resting, table.quiz)).toEqual({ at: "break", clock: { run: true, leftMs: 300_000 } });
    expect(showOf(table.move(resting, { type: "breakToggle" }), table.quiz)).toEqual({ at: "break", clock: { run: false, leftMs: 300_000 } });
    const q1 = goTo(table, game, "question", "q1");
    expect(showOf(table.move(q1, { type: "black" }), table.quiz)).toMatchObject({ at: "question", q: { id: "q1" }, paused: true });
    // A timer not started yet is not paused: the phone shows no clock until it runs.
    expect(showOf(table.move(q1, { type: "timerPause" }), table.quiz)).not.toHaveProperty("paused");
    const running = table.move(q1, { type: "timerStart" });
    expect(showOf(table.move(running, { type: "timerPause" }), table.quiz)).toMatchObject({ at: "question", paused: true, clock: { run: false } });
    expect(showOf(q1, table.quiz)).not.toHaveProperty("paused");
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
  const key = (run: boolean | null, leftMs: number | null, q = "q1"): ShownKey => ({ at: "question", q, run, leftMs, body: null });
  const plain = (at: ShownKey["at"]): ShownKey => ({ at, q: null, run: null, leftMs: null, body: null });

  it("is read from a show and from a room's picture", () => {
    expect(shownKeyOf({ at: "lobby" })).toEqual({ ...plain("lobby"), body: '{"at":"lobby"}' });
    const question = phoneQuestionOf(table.quiz, "q1");
    if (question === null) throw new Error("q1 is asked");
    expect(shownKeyOf({ at: "question", q: question, clock: { run: true, leftMs: 5 } })).toMatchObject({ ...key(true, 5), body: expect.not.stringContaining("clock") as unknown });
    expect(shownKeyOf({ at: "question", q: question, clock: null })).toMatchObject({ at: "question", q: "q1", run: null, leftMs: null });
    expect(shownKeyOf({ at: "break", clock: { run: true, leftMs: 9 } })).toEqual({ at: "break", q: null, run: true, leftMs: 9, body: '{"at":"break"}' });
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
    expect(isSameShown(plain("wait"), plain("end"))).toBe(false);
    expect(isSameShown(key(true, 4_000), key(true, 10_000))).toBe(false);
    expect(isSameShown(key(false, 4_000), key(true, 4_000))).toBe(false);
    expect(isSameShown(key(true, 4_000), key(false, 4_000))).toBe(false);
    expect(isSameShown(key(false, 4_000), key(false, 6_000))).toBe(false);
  });
});

describe("the shown key of the screens around the questions", () => {
  const round = { no: 1, of: 2, name: "r1", kind: "standard" };
  const teams = (total: number) => [{ seat: 1, name: "Owls", hero: "wizard", total, place: 1 }];

  it("differs when what a screen says changes (a team's points), not when only its clock runs down", () => {
    expect(isSameShown(shownKeyOf({ at: "board", teams: teams(1) }), shownKeyOf({ at: "board", teams: teams(1) }))).toBe(true);
    expect(isSameShown(shownKeyOf({ at: "board", teams: teams(1) }), shownKeyOf({ at: "board", teams: teams(2) }))).toBe(false);
    expect(isSameShown(shownKeyOf({ at: "break", clock: { run: true, leftMs: 9_000 } }), shownKeyOf({ at: "break", clock: { run: true, leftMs: 8_000 } }))).toBe(true);
    expect(isSameShown(shownKeyOf({ at: "break", clock: { run: true, leftMs: 9_000 } }), shownKeyOf({ at: "break", clock: { run: false, leftMs: 9_000 } }))).toBe(false);
  });

  it("is sent again after a room's picture when the picture cannot tell what the screen said", () => {
    const idle: ShownKey = { at: "wait", q: null, run: null, leftMs: null, body: null };
    expect(isSameShown(idle, shownKeyOf({ at: "wait" }))).toBe(true);
    expect(isSameShown(idle, shownKeyOf({ at: "round", round }))).toBe(false);
    const ended: ShownKey = { ...idle, at: "end" };
    expect(isSameShown(ended, shownKeyOf({ at: "end" }))).toBe(true);
    expect(isSameShown(ended, shownKeyOf({ at: "end", teams: teams(3) }))).toBe(false);
  });
});
