// A round whose answers stay open until the host leaves its questions (docs/online/EARLIER-ANSWERS.md §3), end to end:
// the host's game and session, the room and the phones. Each edge case of the design has its test; what a phone reads as
// "the quizmaster has your answers" is held against what the host's game counts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type PhoneModel, phoneAnswerView, phoneHandedIn, phoneRound } from "@simeonts/quizzard-quiz-online-core";
import { onlineOf } from "../src/host/index.ts";
import { RoundGame, type RoundOptions, pyramid, written } from "./round-game.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const ROUNDS = [written("a", 3), written("b", 2)];

/** A game on the first question of its first round. */
async function onFirst(teams = 2, options: RoundOptions = {}, rounds = ROUNDS): Promise<RoundGame> {
  const game = await RoundGame.open(rounds, teams, options);
  game.goTo("question", `${rounds[0]?.id ?? ""}q1`);
  return game;
}

/** Next until the round's questions are left. */
function leaveRound(game: RoundGame): void {
  for (let left = 60; left > 0 && game.screen.startsWith("question"); left -= 1) game.next();
  expect(game.screen).toBe("answers");
}

const openOn = (model: PhoneModel): readonly string[] => phoneRound(model).filter((item) => item.isOpen).map((item) => item.question.id);

describe("answers to the round's earlier questions", () => {
  it("a first answer and a change to questions the host has left count, and the phone hears they are held", async () => {
    const game = await onFirst();
    game.phone(0).type("aq1", "wrong");
    game.next();
    game.next();
    game.phone(0).type("aq1", "right");
    game.phone(1).type("aq2", "late thought");
    expect(openOn(game.phone(0).model)).toEqual(["aq1", "aq2", "aq3"]);
    expect(phoneHandedIn(game.phone(0).model)).toBeNull();
    leaveRound(game);
    expect([game.counted(0), game.counted(1)]).toEqual([{ aq1: "right" }, { aq2: "late thought" }]);
    expect(phoneHandedIn(game.phone(0).model)).toEqual({ state: "held", sent: 1, have: 1, missing: [], late: [] });
    expect(phoneHandedIn(game.phone(1).model)).toMatchObject({ state: "held", sent: 1 });
  });

  it("an answer typed as the host moves on is not lost: it arrives as an earlier answer", async () => {
    const game = await onFirst(1);
    // The host's Next is on its way; the phone still shows the first question.
    game.press({ type: "next" });
    game.phone(0).type("aq1", "typed as he moved on");
    game.settle();
    expect(game.screen).toBe("question aq2");
    expect(phoneAnswerView(game.phone(0).model, "aq1")).toMatchObject({ state: "saved" });
    game.phone(0).type("aq1", "typed after the next question came");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "typed after the next question came" });
  });

  it("the time running out closes nothing: the question stays open until the round is left", async () => {
    const game = await onFirst(1);
    game.timeUp();
    expect(game.room.sent("lock")).toEqual([]);
    game.phone(0).type("aq1", "slow");
    expect(phoneAnswerView(game.phone(0).model)).toMatchObject({ state: "saved" });
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "slow" });
  });

  it("a cleared answer is cleared on the host's device, and is nothing missing", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "no");
    game.next();
    expect(game.counted(0)).toEqual({ aq1: "no" });
    game.phone(0).type("aq1", null);
    leaveRound(game);
    expect(game.counted(0)).toEqual({});
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 0, have: 0 });
  });

  it("each lock already brings the sheet so far: the host's game holds it before the round ends", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "one");
    game.next();
    game.phone(0).type("aq1", "two");
    game.next();
    expect(game.counted(0)).toEqual({ aq1: "two" });
  });
});

describe("Back", () => {
  it("inside the open round: the question is asked again with the team's answer, and the host sees who has answered", async () => {
    const game = await onFirst();
    game.phone(0).type("aq1", "first");
    game.next();
    game.back();
    expect(game.screen).toBe("question aq1");
    expect(game.online).toMatchObject({ phase: "open", open: { q: "aq1" } });
    expect(game.online.open?.answered).toHaveLength(1);
    game.phone(0).type("aq1", "second");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "second" });
  });

  it("into a shut round: its questions stay closed; what the phones hear is still that their answers are held", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "kept");
    leaveRound(game);
    const shows = game.room.sent("show").length;
    game.back();
    expect(game.screen).toBe("question aq3");
    expect(game.online.phase).toBe("revealed");
    expect(game.room.sent("show").length).toBeGreaterThan(shows);
    expect(openOn(game.phone(0).model)).toEqual([]);
    game.phone(0).type("aq1", "changed my mind");
    game.next();
    expect([game.screen, game.counted(0)]).toEqual(["answers", { aq1: "kept" }]);
  });

  it("out of the round and in again before every question was asked: the rest of the round is still asked", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "one");
    game.back();
    expect(game.screen).not.toContain("question");
    game.next();
    expect([game.screen, game.online.phase, openOn(game.phone(0).model)]).toEqual(["question aq1", "revealed", []]);
    game.next();
    expect(game.screen).toBe("question aq2");
    game.phone(0).type("aq2", "two");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "one", aq2: "two" });
  });
});

describe("pages that reload and links that drop", () => {
  it("a phone that reloads mid-round has every answer back, open, and changes one", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "one");
    game.next();
    game.phone(0).type("aq2", "two");
    game.phone(0).drop(true);
    game.phone(0).connect();
    game.settle();
    expect(phoneRound(game.phone(0).model).map((item) => [item.question.id, item.isOpen, item.view?.given])).toEqual([["aq1", true, { type: "open", text: "one" }], ["aq2", true, { type: "open", text: "two" }]]);
    game.phone(0).type("aq1", "one!");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "one!", aq2: "two" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 2 });
  });

  it("a phone that reloads after the round is left is told again that its answers are held", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "one");
    leaveRound(game);
    game.phone(0).drop(true);
    game.phone(0).connect();
    game.settle();
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1, have: 1 });
  });

  it("the host reloads mid-round: the round goes on open, with the answers given meanwhile", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "one");
    game.next();
    game.reload();
    game.phone(0).type("aq1", "while he was away");
    game.settle();
    expect(game.online).toMatchObject({ phase: "open", link: "on", open: { q: "aq2" } });
    expect(openOn(game.phone(0).model)).toEqual(["aq1", "aq2"]);
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "while he was away" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held" });
  });

  it.each([["before the lock reached the room", 0], ["between the lock and its answers", 1], ["with the answers on their way", 2]])("the host reloads %s: the held move runs once the room is back", async (_name, arrived) => {
    const game = await onFirst(1);
    game.goTo("question", "aq3");
    game.phone(0).type("aq1", "passed over by the jump");
    game.press({ type: "next" });
    game.room.letThrough(arrived);
    game.reload();
    game.settle();
    expect(game.screen).toBe("answers");
    expect(game.counted(0)).toEqual({ aq1: "passed over by the jump" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
  });

  it("the host reloads after the round is left: the phones hear again, from the saved game's numbers", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "one");
    leaveRound(game);
    const receipts = game.room.sent("receipt").length;
    game.reload();
    game.settle();
    expect(game.room.sent("receipt").slice(receipts)).toEqual([expect.objectContaining({ to: { 1: { round: "s1", have: [{ q: "aq1", n: 1 }] } } })]);
  });

  it("two sockets of one team: the second takes the seat, both screens' answers are one sheet", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "first screen");
    // The same team on another device: it has the seat and its token.
    game.phone(0).connect();
    game.settle();
    expect(phoneRound(game.phone(0).model)[0]?.view).toMatchObject({ given: { text: "first screen" } });
    game.phone(0).type("aq1", "second screen");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "second screen" });
    expect(game.state.teams).toHaveLength(1);
  });

  it("the room restarts and loses an answer it had confirmed: the phone says so, never that it is held", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "old");
    game.next();
    game.phone(0).type("aq1", "new");
    game.room.reset();
    game.phone(0).cut();
    vi.advanceTimersByTime(3_000);
    game.phone(0).connect();
    game.settle();
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "old" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "missing", missing: ["aq1"] });
  });
});

describe("the sheet shuts", () => {
  it("an answer in flight as the host leaves the round counts, or its team is told it came too late", async () => {
    const game = await onFirst(2);
    game.goTo("question", "aq3");
    game.press({ type: "next" });
    game.phone(0).type("aq1", "just in time");
    game.room.settle(); // the lock arrives; the phones have not read the new screen yet
    game.phone(1).type("aq1", "too late");
    game.settle();
    expect([game.counted(0), game.counted(1)]).toEqual([{ aq1: "just in time" }, {}]);
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1, late: [] });
    expect(phoneHandedIn(game.phone(1).model)).toMatchObject({ state: "held", sent: 0, late: ["aq1"] });
  });

  it("the next round is a sheet of its own: the round before stays closed", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "one");
    leaveRound(game);
    game.goTo("question", "bq1");
    expect(openOn(game.phone(0).model)).toEqual(["bq1"]);
    game.phone(0).type("aq1", "no");
    game.phone(0).type("bq1", "yes");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "one", bq1: "yes" });
    expect(game.room.sent("lock").filter((lock) => lock.last === true).map((lock) => lock.q)).toEqual(["aq3", "bq2"]);
  });
});

describe("teams and games that begin in the middle", () => {
  it("a team that joins mid-round answers the questions before it came", async () => {
    const game = await onFirst(1);
    game.next();
    game.next();
    const late = game.join();
    game.settle();
    expect(openOn(late.model)).toEqual(["aq1", "aq2", "aq3"]);
    late.type("aq1", "me too");
    leaveRound(game);
    expect(game.counted(1)).toEqual({ aq1: "me too" });
    expect(phoneHandedIn(late.model)).toMatchObject({ state: "held", sent: 1 });
  });

  it("'Start the game again' mid-round: the old answers are nowhere, the round is asked anew", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "first game");
    game.next();
    game.press({ type: "restart" });
    game.settle();
    game.goTo("question", "aq1");
    expect(phoneRound(game.phone(0).model).map((item) => [item.question.id, item.isOpen, item.view])).toEqual([["aq1", true, null]]);
    game.phone(0).type("aq1", "second game");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "second game" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
  });

  it("'Start the game again' while a lock is on its way: the late set of the old game changes nothing", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "first game");
    game.press({ type: "next" });
    game.press({ type: "restart" });
    game.settle();
    expect(game.counted(0)).toEqual({});
    game.goTo("question", "aq1");
    expect(game.online).toMatchObject({ phase: "open", sheet: { key: "s2" } });
    expect(game.counted(0)).toEqual({});
  });

  it("the host plays on by hand mid-round: the game goes on without the room, no question waits for it", async () => {
    const game = await onFirst(2);
    game.phone(0).type("aq1", "one");
    game.next();
    game.room.losesLocks = true;
    game.next();
    expect([game.screen, game.online.phase]).toEqual(["question aq2", "locking"]);
    game.playByHand();
    expect(onlineOf(game.state)).toBeUndefined();
    expect(game.state.teams).toHaveLength(2);
    game.next();
    expect(game.screen).toBe("question aq3");
    expect(game.room.state).toBeNull();
  });
});

describe("a long round", () => {
  it("of 40 questions: the last 24 before the one on show take changes, every answer of all 40 is held", async () => {
    const game = await onFirst(2, {}, [written("a", 40)]);
    for (let no = 1; no <= 40; no += 1) {
      game.room.now += 5_000;
      game.phone(0).type(`aq${String(no)}`, `answer ${String(no)}`);
      if (no < 40) game.next();
    }
    expect(openOn(game.phone(0).model)).toEqual(Array.from({ length: 25 }, (_, index) => `aq${String(index + 16)}`));
    game.phone(0).type("aq15", "too far back");
    game.phone(0).type("aq16", "still open");
    leaveRound(game);
    expect(Object.keys(game.counted(0))).toHaveLength(40);
    expect(game.counted(0)).toMatchObject({ aq1: "answer 1", aq15: "answer 15", aq16: "still open" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 40, have: 40 });
  });

  it("of very long questions: the show carries the newest that fit its budget, and every frame is taken", async () => {
    const game = await onFirst(1, {}, [written("a", 25, "ж".repeat(500))]);
    for (let no = 1; no < 25; no += 1) {
      game.room.now += 5_000;
      game.next();
    }
    const shown = openOn(game.phone(0).model);
    expect(shown.length).toBeGreaterThan(10);
    expect(shown.length).toBeLessThan(25);
    expect(shown.at(-1)).toBe("aq25");
  });
});

describe("a Golden pyramid", () => {
  const items = (value: string, count: number): { readonly type: "list"; readonly items: readonly string[] } => ({ type: "list", items: Array.from({ length: count }, () => value) });

  it("keeps its hard clock: the time running out locks the round for good, and its answers get a receipt", async () => {
    const game = await RoundGame.open([pyramid("p"), written("b", 1)], 1);
    game.goTo("pyramid");
    expect(game.room.sent("show").at(-1)?.show).toMatchObject({ round: "s1" });
    expect(game.room.sent("show").at(-1)?.show).not.toHaveProperty("soft");
    game.phone(0).input({ type: "answer", q: "pq2", given: items("x", 2) });
    game.timeUp();
    expect(game.room.sent("lock")).toEqual([expect.objectContaining({ q: "pq1", last: true })]);
    expect(game.online.phase).toBe("revealed");
    game.phone(0).input({ type: "answer", q: "pq2", given: items("y", 2) });
    game.next();
    expect(game.counted(0)).toEqual({ pq2: JSON.stringify(items("x", 2)) });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
  });
});

describe("pages and rooms of another release", () => {
  it("an old phone page plays the round as before beside a new one; the room never sends it away", async () => {
    const game = await onFirst(2, { oldPhones: [0] });
    game.phone(0).type("aq1", "old page");
    game.phone(1).type("aq1", "new page");
    game.next();
    expect(game.phone(0).model).toMatchObject({ link: "on", earlier: [], sheet: null, picture: { state: "open" } });
    game.phone(0).type("aq2", "old page two");
    leaveRound(game);
    expect(game.phone(0).model.link).toBe("on");
    expect(phoneHandedIn(game.phone(0).model)).toBeNull();
    expect(game.counted(0)).toEqual({ aq1: "old page", aq2: "old page two" });
  });

  it("a game saved by a host page without the feature goes on; its next round keeps a sheet", async () => {
    const game = await onFirst(1, { earlierAnswers: "off" });
    game.phone(0).type("aq1", "one");
    game.next();
    expect(game.online.sheet).toBeUndefined();
    game.reload({ earlierAnswers: "round" });
    game.settle();
    game.phone(0).type("aq2", "two");
    leaveRound(game);
    expect(game.counted(0)).toMatchObject({ aq1: "one", aq2: "two" });
    game.goTo("question", "bq1");
    expect(game.online.sheet).toMatchObject({ round: "b" });
  });

  it("the switch goes off between two loads of the page: the round under way ends as it began, the next has no sheet", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "one");
    game.next();
    game.reload({ earlierAnswers: "off" });
    game.settle();
    game.phone(0).type("aq1", "two");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "two" });
    game.goTo("question", "bq1");
    expect(game.online.sheet).toBeUndefined();
    expect(game.room.sent("show").at(-1)?.show).not.toHaveProperty("round");
  });
});
