// @vitest-environment jsdom
// The stage's screens on the phone (Moni 2026-12-16: a team may play away from the big screen and must know what
// happens): a round's opening, "The round is over" with the team's hero and the round that follows, each answer with the team's result as it comes, the round's points with
// every result (numbered within the round; ✓ or ✗, the right answer, its own, the points) and what comes next, the leaderboard, a break with its
// countdown, the black screen, a task, the tiebreak, the end with the team's place, the paused question — and the
// answer typed and never saved that still counts.
import type { PhoneRound, PhoneStanding, Result } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTOSAVE_MS } from "../src/phone/pads/typed.ts";
import { closePages, openPage, press, settle, titleOf, typeInto } from "./phone-page.ts";
import { PhoneRoom, ROOM_PIN } from "./phone-room.ts";

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  closePages();
  vi.useRealTimers();
});

/** A page whose team "Owls" joined the room with the duck: seat 1. */
async function joined(room: PhoneRoom): Promise<ReturnType<typeof openPage>> {
  const opened = openPage(room, { hash: `#${ROOM_PIN}` });
  await settle(room);
  typeInto(opened.root.querySelector<HTMLInputElement>("input[name=team]"), "Owls");
  opened.root.querySelector<HTMLButtonElement>(".join-hero:nth-child(6)")?.click();
  press(opened.root, "Join the game");
  await settle(room);
  return opened;
}

const ROUND: PhoneRound = { no: 1, of: 2, name: "Capitals", kind: "standard", rules: "Write the city only.", from: 1, to: 2 };
const NEXT: PhoneRound = { no: 2, of: 2, name: "Music", kind: "standard" };
/** A written question as a phone is asked it. */
interface Asked {
  readonly id: string;
  readonly no: number;
  readonly of: number;
  readonly text: string;
  readonly type: "open";
}
const Q1 = { id: "q1", no: 1, of: 3, text: "Capital of France?", type: "open" } as const;
const Q2 = { id: "q2", no: 2, of: 3, text: "Capital of Italy?", type: "open" } as const;
const OWLS: PhoneStanding = { seat: 1, name: "Owls", hero: "duck", total: 1, place: 2, round: 1 };
const CATS: PhoneStanding = { name: "Cats", hero: "wizard", total: 2, place: 1, round: 2 };

const text = (root: HTMLElement): string => root.querySelector(".join-body")?.textContent ?? "";
const status = (root: HTMLElement): string => root.querySelector(".join-status")?.textContent ?? "";
const field = (root: HTMLElement): HTMLInputElement => {
  const input = root.querySelector<HTMLInputElement>("input#join-answer");
  if (input === null) throw new Error("no answer field");
  return input;
};
const answers = (room: PhoneRoom): unknown[] => room.sent("answer").map((frame) => frame["given"]);

/** The team answers question `q` with `answer` and presses „Запиши“; the room locks it. */
async function answered(room: PhoneRoom, root: HTMLElement, q: Asked, answer: string): Promise<void> {
  room.show({ at: "question", q, clock: { run: true, leftMs: 30_000 } });
  await settle(room);
  typeInto(field(root), answer);
  press(root, "Save");
  await settle(room);
  room.host({ t: "lock", q: q.id });
  await settle(room);
}

const result = (q: Asked, right: string, own: string, mark: Result["mark"], points: number | null): Result =>
  ({ q: q.id, no: q.no, text: q.text, right, own: { type: "open", text: own }, mark, points });

describe("the stage's screens on the phone", () => {
  it("a round's opening: where it is, its name, its rules; then „The round is over“ with the team's hero and the round after the answers", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "round", round: ROUND });
    await settle(room);
    expect(titleOf(root)).toBe("Capitals");
    expect(text(root)).toContain("Round 1 of 2");
    expect(text(root)).toContain("Write the city only.");
    expect(text(root)).toContain("Get ready: the first question comes here.");
    room.show({ at: "answers", round: ROUND, next: { no: 2, of: 2, name: "Music", kind: "standard", from: 3, to: 10 } });
    await settle(room);
    expect(titleOf(root)).toBe("The round is over");
    expect(text(root)).toContain("The right answers of round 1 come now, one by one.");
    // The round after the answers by its name, with its questions in brackets.
    expect(root.querySelector(".join-next")?.textContent).toBe("After the answers: Music (8 questions)");
    // No pens on a phone: the team's own hero looks on, not a pencil sign.
    expect(root.querySelector(".join-body .join-figure")).not.toBeNull();
    expect(root.querySelector(".join-body .join-sign")).toBeNull();
  });

  it("names a round without a name by its number, counts one question as one, and says when it was the last round", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "answers", round: ROUND, next: { no: 3, of: 4, name: " ", kind: "standard", from: 9, to: 9 } });
    await settle(room);
    expect(root.querySelector(".join-next")?.textContent).toBe("After the answers: Round 3/4 (1 question)");
    // A round whose questions were not said (an older host) has no brackets.
    room.show({ at: "answers", round: { ...ROUND, no: 2 }, next: { no: 3, of: 4, name: "Music", kind: "standard" } });
    await settle(room);
    expect(root.querySelector(".join-next")?.textContent).toBe("After the answers: Music");
    room.show({ at: "answers", round: { ...ROUND, no: 2, of: 2 } });
    await settle(room);
    expect(root.querySelector(".join-next")?.textContent).toBe("That was the last round.");
  });

  it("a round played in the room says so and promises no question", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "round", round: { no: 2, of: 2, name: "Jokes", kind: "laugh" } });
    await settle(room);
    expect(text(root)).toContain("Make the quizmaster laugh");
    expect(text(root)).not.toContain("the first question comes here");
  });

  it("a closed question keeps its final answer while the stage waits on it", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    await answered(room, root, Q1, "Paris");
    room.show({ at: "wait" });
    await settle(room);
    expect(titleOf(root)).toBe("The question is closed");
    expect(text(root)).toContain("Paris");
  });

  it("an answer on the big screen: the right one at once, the team's result in place when it comes", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    await answered(room, root, Q1, "Paris");
    room.show({ at: "answer", q: { id: "q1", no: 1, of: 3, text: "Capital of France?" }, right: "Paris" });
    await settle(room);
    expect(root.querySelector(".join-q-meta")?.textContent).toBe("Answer to question 1 of 3");
    expect(titleOf(root)).toBe("Capital of France?");
    const card = root.querySelector<HTMLElement>(".join-result");
    expect(card?.textContent).toContain("Waiting for the check");
    expect(card?.textContent).toContain("Right answerParis");
    expect(card?.textContent).toContain("Your answerParis");
    room.host({ t: "result", to: { 1: result(Q1, "Paris", "Paris", "right", 1) } });
    await settle(room);
    expect(root.querySelector(".join-result")).toBe(card);
    expect(card?.dataset["verdict"]).toBe("right");
    expect(card?.textContent).toContain("+1");
  });

  it("an answer to a question this phone was not shown says so", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "answer", q: { id: "q9", no: 9, of: 9, text: "Late one?" }, right: "Yes" });
    await settle(room);
    expect(text(root)).toContain("Your team did not answer this question on this phone.");
  });

  it("the round's points: the team's own, each result with ✓ or ✗, the right answer, its own, and what comes next", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "round", round: ROUND });
    await settle(room);
    await answered(room, root, Q1, "Paris");
    await answered(room, root, Q2, "Milan");
    room.host({ t: "result", to: { 1: result(Q2, "Rome", "Milan", "wrong", 0) } });
    room.host({ t: "result", to: { 1: result(Q1, "Paris", "Paris", "right", 1) } });
    room.show({ at: "score", round: ROUND, teams: [CATS, OWLS], next: NEXT });
    await settle(room);
    expect(titleOf(root)).toBe("Round 1: your points");
    expect(root.querySelector(".join-tally")?.textContent).toBe("Points this round+1Total1Place (of 2)2");
    const lines = [...root.querySelectorAll<HTMLElement>(".join-line")];
    expect(lines.map((line) => line.dataset["verdict"])).toEqual(["right", "wrong"]);
    expect(lines[0]?.textContent).toContain("1. Capital of France?");
    expect(lines[1]?.textContent).toContain("Right answerRome");
    expect(lines[1]?.textContent).toContain("Your answerMilan");
    expect(lines[1]?.querySelector("[role=img]")?.getAttribute("aria-label")).toBe("Wrong");
    expect(root.querySelector(".join-next")?.textContent).toMatch(/^Next: Music( \(\d+ questions?\))?$/);
  });

  it("the points of a later round number its questions from 1, whatever their number in the quiz", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    // Round 2 holds the quiz's questions 4 and 5: a phone asks them as 1 and 2 of 2, their results carry 4 and 5.
    const round: PhoneRound = { no: 2, of: 2, name: "Music", kind: "standard", from: 4, to: 5 };
    const first: Asked = { ...Q1, id: "q4", no: 1, of: 2 };
    const second: Asked = { ...Q2, id: "q5", no: 2, of: 2 };
    room.show({ at: "round", round });
    await settle(room);
    await answered(room, root, first, "Paris");
    await answered(room, root, second, "Milan");
    room.host({ t: "result", to: { 1: { ...result(first, "Paris", "Paris", "right", 1), no: 4 } } });
    room.host({ t: "result", to: { 1: { ...result(second, "Rome", "Milan", "wrong", 0), no: 5 } } });
    room.show({ at: "score", round, teams: [CATS, OWLS] });
    await settle(room);
    const heads = [...root.querySelectorAll<HTMLElement>(".join-line .join-line-text")].map((line) => line.textContent);
    expect(heads).toEqual(["1. Capital of France?", "2. Capital of Italy?"]);
  });

  it("the leaderboard: every team by place, the team's own marked; the last round says so", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "board", round: ROUND, teams: [CATS, OWLS] });
    await settle(room);
    expect(titleOf(root)).toBe("Standings");
    const rows = [...root.querySelectorAll<HTMLElement>(".join-board-row")];
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual(["Cats: 2 points, place 1", "Owls: 1 points, place 2"]);
    expect(rows.map((row) => row.hasAttribute("data-mine"))).toEqual([false, true]);
    expect(root.querySelector(".join-next")?.textContent).toBe("That was the last round.");
  });

  it("a break counts down in minutes and seconds, and says when it stands still", async () => {
    const room = new PhoneRoom();
    const { root, clock } = await joined(room);
    room.show({ at: "break", clock: { run: true, leftMs: 600_000 } });
    await settle(room);
    expect(titleOf(root)).toBe("Break");
    const timer = root.querySelector<HTMLElement>("[role=timer]");
    expect(timer?.textContent).toBe("10:00");
    clock.now += 65_000;
    await vi.advanceTimersByTimeAsync(250);
    expect(timer?.textContent).toBe("8:55");
    room.show({ at: "break", clock: { run: false, leftMs: 535_000 } });
    await settle(room);
    expect(text(root)).toContain("The break is paused");
  });

  it("the points of a round played in the room say who gave them; a round of questions says that none arrived", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "score", round: { no: 2, of: 2, name: "Jokes", kind: "laugh", from: 3, to: 3 }, teams: [CATS, OWLS] });
    await settle(room);
    expect(text(root)).toContain("This round was played in the room: the quizmaster gave the points.");
    expect(text(root)).not.toContain("No answers of yours");
    room.show({ at: "score", round: ROUND, teams: [CATS, OWLS], next: NEXT });
    await settle(room);
    expect(text(root)).toContain("No answers of yours reached this phone in this round.");
  });

  it("the black screen, a task with its time, the tiebreak and the end with the team's place", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "black" });
    await settle(room);
    expect(titleOf(root)).toBe("Eyes on the quizmaster");
    room.show({ at: "task", q: { id: "q3", no: 3, of: 3, text: "Tell a joke" }, clock: { run: false, leftMs: 300_000 }, paused: true });
    await settle(room);
    expect(titleOf(root)).toBe("Tell a joke");
    expect(root.querySelector<HTMLElement>(".join-paused")?.hidden).toBe(false);
    expect(root.querySelector("[role=timer]")?.textContent).toBe("5:00");
    expect(root.querySelector(".join-q-meta")?.textContent).toContain("Question 3 of 3");
    // A tiebreak question is none of the quiz's numbered questions: the phone names the tiebreak instead.
    room.show({ at: "task", q: { id: "tq", no: 4, of: 4, text: "How many?" }, clock: null, tiebreak: true });
    await settle(room);
    expect(root.querySelector(".join-q-meta")?.textContent).toContain("Tiebreak");
    expect(root.querySelector(".join-q-meta")?.textContent).not.toContain("Question");
    expect(text(root)).toContain("Tiebreak question: answer the quizmaster in the room.");
    room.show({ at: "tiebreak", teams: [{ ...OWLS, place: 1 }, CATS] });
    await settle(room);
    expect(text(root)).toContain("Your team is level on first place.");
    room.show({ at: "end", teams: [CATS, OWLS] });
    await settle(room);
    expect(titleOf(root)).toBe("The game is over");
    expect(root.querySelector(".join-place")?.textContent).toBe("Your team: place 2 of 2, 1 points");
  });

  it("a paused question says so and still takes the answer", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "question", q: Q1, clock: { run: true, leftMs: 30_000 } });
    await settle(room);
    const paused = root.querySelector<HTMLElement>(".join-paused");
    expect(paused?.hidden).toBe(true);
    const input = field(root);
    room.show({ at: "question", q: Q1, clock: { run: false, leftMs: 20_000 }, paused: true });
    await settle(room);
    expect(field(root)).toBe(input);
    expect(paused?.hidden).toBe(false);
    expect(paused?.textContent).toBe("Paused The quizmaster paused the time. You can still change your answer.");
    typeInto(input, "Paris");
    press(root, "Save");
    await settle(room);
    expect(answers(room)).toEqual([{ type: "open", text: "Paris" }]);
  });
});

describe("an answer typed and never saved (Moni 2026-12-16)", () => {
  it("saves itself after a pause in typing; nothing while still typing, never an empty answer", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "question", q: Q1, clock: { run: true, leftMs: 30_000 } });
    await settle(room);
    typeInto(field(root), "Par");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS - 100);
    typeInto(field(root), "Paris");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS - 100);
    expect(answers(room)).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    await settle(room);
    expect(answers(room)).toEqual([{ type: "open", text: "Paris" }]);
    expect(status(root)).toBe("Saved. You can change it while the time runs.");
    typeInto(field(root), "   ");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS);
    await settle(room);
    expect(answers(room)).toHaveLength(1);
  });

  it("saves itself when the field is left or the page goes to the background, once", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "question", q: Q1, clock: { run: true, leftMs: 30_000 } });
    await settle(room);
    typeInto(field(root), "Rome");
    field(root).dispatchEvent(new Event("blur"));
    await settle(room);
    expect(answers(room)).toEqual([{ type: "open", text: "Rome" }]);
    press(root, "Save");
    await settle(room);
    expect(answers(room)).toHaveLength(1);
    typeInto(field(root), "Paris");
    window.dispatchEvent(new Event("pagehide"));
    await settle(room);
    expect(answers(room)).toEqual([{ type: "open", text: "Rome" }, { type: "open", text: "Paris" }]);
  });

  it("is sent when the time runs out with the words not saved; the room decides whether in time", async () => {
    const room = new PhoneRoom();
    const { root, clock } = await joined(room);
    room.show({ at: "question", q: Q1, clock: { run: true, leftMs: 5_000 } });
    await settle(room);
    typeInto(field(root), "Paris");
    clock.now += 5_000;
    await vi.advanceTimersByTimeAsync(250);
    await settle(room);
    expect(answers(room)).toEqual([{ type: "open", text: "Paris" }]);
  });
});
