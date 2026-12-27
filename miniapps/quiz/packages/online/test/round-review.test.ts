// The review of the open round's answers (docs/online/EARLIER-ANSWERS.md §9 "Review 2026-12-27"), each finding as it was
// reproduced: the real host game and session, the room's machine and phone models over the fake room. A phone must never
// stay on "waiting" with every link up, never read "held" for something the host's sheet does not have, and never lose a
// change without a word.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { phoneAnswerView, phoneHandedIn, phoneLateBefore, phoneRound } from "@simeonts/quizzard-quiz-online-core";
import { onlineOf } from "../src/host/index.ts";
import { RoundGame, type RoundOptions, pyramid, written } from "./round-game.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const ROUNDS = [written("a", 3), written("b", 2)];

/** A game on the first question of its first round. */
async function onFirst(teams = 1, options: RoundOptions = {}, rounds = ROUNDS): Promise<RoundGame> {
  const game = await RoundGame.open(rounds, teams, options);
  game.goTo("question", "aq1");
  return game;
}

/** Next until the round's questions are left. */
function leaveRound(game: RoundGame): void {
  for (let left = 60; left > 0 && game.screen.startsWith("question"); left -= 1) game.next();
  expect(game.screen).toBe("answers");
}

/** The host's link comes back by its own timer, and everything arrives. */
function hostBack(game: RoundGame): void {
  vi.advanceTimersByTime(40_000);
  game.settle();
  expect(game.online.link).toBe("on");
}

/** The phone's page is opened again. */
function reopened(game: RoundGame, index: number): void {
  game.phone(index).drop(true);
  game.phone(index).connect();
  game.settle();
}

/** The host types a team's points of a round by hand. */
function typePoints(game: RoundGame, index: number, roundId: string, value: number): void {
  game.press({ type: "setScore", roundId, teamId: game.teamId(index), value });
  game.settle();
}

describe("1 · what the phones were told is told again after the host's link was lost", () => {
  it("the receipt: a phone that reloaded while the host was away does not stay on 'waiting'", async () => {
    const game = await onFirst(2);
    game.phone(0).type("aq1", "one");
    leaveRound(game);
    game.room.cutHost();
    reopened(game, 0);
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "waiting" });
    hostBack(game);
    expect(game.phones.map((phone) => phoneHandedIn(phone.model)?.state)).toEqual(["held", "held"]);
  });

  it("the receipt: a phone that was away when it was relayed, and came back while the host was away, hears it", async () => {
    const game = await onFirst();
    game.phone(0).type("aq1", "one");
    game.phone(0).drop();
    leaveRound(game);
    game.room.cutHost();
    game.phone(0).connect();
    game.settle();
    hostBack(game);
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1, have: 1 });
  });

  it.each(["round", "off"] as const)("the reveal's result, with the switch '%s': the phone that reloaded meanwhile has it again", async (earlierAnswers) => {
    const game = await onFirst(1, { earlierAnswers });
    game.phone(0).type("aq1", "right");
    leaveRound(game);
    game.goTo("answer", "aq1");
    expect(game.phone(0).model.results.map((result) => result.q)).toEqual(["aq1"]);
    game.room.cutHost();
    reopened(game, 0);
    expect(game.phone(0).model.results).toEqual([]);
    hostBack(game);
    expect(game.phone(0).model.results).toMatchObject([{ q: "aq1", mark: "right" }]);
  });

  it("a long round's results fit the room's rate: a link lost again and again never ends the host's connection", async () => {
    const game = await onFirst(2, {}, [written("a", 50)]);
    game.goTo("answers", "a");
    game.goTo("score", "a");
    for (let cuts = 0; cuts < 3; cuts += 1) {
      game.room.now += 60_000;
      const sent = game.room.fromHost.length;
      game.room.cutHost();
      hostBack(game);
      expect(game.room.fromHost.length - sent).toBeLessThan(120);
      expect(game.room.fromHost.length - sent).toBeGreaterThan(50);
    }
    expect(game.room.sockets).toHaveLength(4);
  });

  it("the round's opening on the screen, then Back: a phone that reloaded there still reads 'held'", async () => {
    const game = await onFirst();
    game.phone(0).type("aq1", "one");
    leaveRound(game);
    game.goTo("rules", "b");
    reopened(game, 0);
    game.goTo("score", "a");
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
  });
});

describe.each(["round", "off"] as const)("2 · a team whose phone sleeps when the host comes back, with the switch '%s'", (earlierAnswers) => {
  it("joined and answered while the host was away: it plays, and its answer counts", async () => {
    const game = await onFirst(1, { earlierAnswers });
    game.room.cutHost();
    const late = game.join();
    late.type("aq1", "right");
    late.drop();
    hostBack(game);
    expect(game.state.teams.map((team) => team.name)).toEqual(["Team 1", "Team 2"]);
    expect(game.room.sent("seat")).toEqual([]);
    leaveRound(game);
    late.connect();
    game.settle();
    expect(late.model.link).toBe("on");
    expect(game.counted(1)).toEqual({ aq1: "right" });
  });

  it("joined the lobby while the host was away: it is in the lobby, and Start does not throw it out", async () => {
    const game = await RoundGame.open(ROUNDS, 1, { earlierAnswers, isStarted: false });
    game.room.cutHost();
    const late = game.join();
    late.drop();
    hostBack(game);
    expect(game.online.lobby.map((entry) => entry.name)).toEqual(["Team 1", "Team 2"]);
    game.next();
    expect(game.state.teams.map((team) => team.name)).toEqual(["Team 1", "Team 2"]);
    expect(game.room.sent("seat")).toEqual([]);
  });

  it("left the lobby while the host was away: it is no team, and a full lobby of 13 has room for the next one", async () => {
    const game = await RoundGame.open(ROUNDS, 13, { earlierAnswers, isStarted: false });
    game.room.cutHost();
    game.phone(4).input({ type: "leave" });
    const next = game.join();
    next.drop();
    hostBack(game);
    expect(game.online.lobby.map((entry) => entry.name).sort()).toEqual(["Team 1", "Team 2", "Team 3", "Team 4", ...[6, 7, 8, 9, 10, 11, 12, 13, 14].map((no) => `Team ${String(no)}`)].sort());
    game.next();
    expect(game.state.teams).toHaveLength(13);
    expect(game.room.sent("seat")).toEqual([]);
  });

  it("removed by the host while it slept: it stays out, and is a new team when it joins again", async () => {
    const game = await onFirst(2, { earlierAnswers });
    game.phone(1).drop();
    game.room.cutHost();
    game.press({ type: "removeTeam", teamId: game.teamId(1) });
    hostBack(game);
    expect(game.state.teams.map((team) => team.name)).toEqual(["Team 1"]);
    expect(game.room.sent("seat")).toEqual([expect.objectContaining({ seat: 2, remove: true })]);
    game.phone(1).connect();
    expect(game.phone(1).model.bye).toBe("removed");
    game.join();
    game.settle();
    expect(game.state.teams.map((team) => team.name)).toEqual(["Team 1", "Team 3"]);
  });

  it("a table of 13 teams has no place for it: the room is told, and nobody else is touched", async () => {
    const game = await onFirst(12, { earlierAnswers });
    game.press({ type: "addTeam", name: "On paper", hero: "" });
    game.room.cutHost();
    const late = game.join();
    late.drop();
    hostBack(game);
    expect(game.state.teams).toHaveLength(13);
    expect(game.room.sent("seat")).toEqual([expect.objectContaining({ seat: 13, remove: true })]);
    late.connect();
    expect(late.model.bye).toBe("removed");
  });
});

describe("3 · points typed by hand", () => {
  it("the answers the team changes afterwards are on the host's sheet, as its phone reads; the points stay as typed", async () => {
    const game = await onFirst(2);
    game.phone(0).type("aq1", "old");
    game.next();
    typePoints(game, 0, "a", 7);
    game.phone(0).type("aq1", "right");
    game.phone(0).type("aq2", "right");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "right", aq2: "right" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 2, have: 2 });
    game.goTo("score", "a");
    expect(game.state.scores["a"]?.[game.teamId(0)]).toBe(7);
    expect(game.state.scores["a"]?.[game.teamId(1)]).toBe(0);
  });

  it("a team that joined while the host was away, as every team's points were typed: the same", async () => {
    const game = await onFirst(1);
    game.press({ type: "setScore", roundId: "a", teamId: game.teamId(0), value: 7 });
    game.phone(0).type("aq1", "one");
    game.room.cutHost();
    game.join();
    hostBack(game);
    expect(game.online).toMatchObject({ phase: "revealed", sheet: { key: "s1", shut: true } });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
  });

  it("a team that joins after every team's points were typed does not open the question again: the first team's answer stays", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "one");
    typePoints(game, 0, "a", 7);
    game.join();
    game.settle();
    expect([game.screen, game.online.phase]).toEqual(["question aq1", "revealed"]);
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
    game.next();
    expect([game.screen, game.online.phase]).toEqual(["question aq2", "open"]);
  });

  it("the only team's: the round ends for the phones, with what they last said", async () => {
    const game = await onFirst(1);
    game.phone(0).type("aq1", "old");
    game.next();
    game.phone(0).type("aq1", "new");
    typePoints(game, 0, "a", 7);
    expect(game.counted(0)).toEqual({ aq1: "new" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
    leaveRound(game);
    expect(game.state.scores["a"]?.[game.teamId(0)]).toBe(7);
  });
});

describe("4 · a change typed offline, the phone back only when the next round is on", () => {
  it("is told as a late change of that round, with what counts, until it was shown", async () => {
    const game = await onFirst();
    game.phone(0).type("aq1", "first");
    game.phone(0).drop();
    game.phone(0).type("aq1", "second");
    leaveRound(game);
    game.goTo("question", "bq1");
    game.phone(0).connect();
    game.settle();
    expect(phoneHandedIn(game.phone(0).model)).toBeNull();
    expect(phoneLateBefore(game.phone(0).model)).toMatchObject([{ question: { id: "aq1", no: 1 }, given: { text: "second" }, counts: { text: "first" } }]);
    game.next();
    expect(phoneLateBefore(game.phone(0).model)).toHaveLength(1);
    game.phone(0).input({ type: "lateShown" });
    expect(phoneLateBefore(game.phone(0).model)).toEqual([]);
    expect(game.counted(0)).toMatchObject({ aq1: "first" });
  });

  it("the game was started again meanwhile: the old game's change is not an answer in the new one", async () => {
    const game = await onFirst();
    game.phone(0).drop();
    game.phone(0).type("aq1", "of the first game");
    game.press({ type: "restart" });
    game.settle();
    game.goTo("question", "aq1");
    game.phone(0).connect();
    game.settle();
    expect(phoneAnswerView(game.phone(0).model, "aq1")).toBeNull();
    expect(phoneLateBefore(game.phone(0).model)).toMatchObject([{ question: { id: "aq1" }, given: { text: "of the first game" }, counts: null }]);
    leaveRound(game);
    expect(game.counted(0)).toEqual({});
  });
});

describe("after 'Start the game again'", () => {
  it.each(["the title", "a jump to the answers"])("a phone that reloads before a question is asked is shown nothing of the old game, on %s", async (where) => {
    const game = await onFirst();
    game.phone(0).type("aq1", "of the first game");
    leaveRound(game);
    game.press({ type: "restart" });
    game.settle();
    if (where !== "the title") game.goTo("answers", "a");
    reopened(game, 0);
    expect(phoneHandedIn(game.phone(0).model)).toBeNull();
    expect(phoneRound(game.phone(0).model)).toEqual([]);
    game.goTo("question", "bq1");
    game.phone(0).type("bq1", "of the second game");
    leaveRound(game);
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
  });

  it("a restart while the room's answers were on their way, the host's link lost: the same", async () => {
    const game = await onFirst();
    game.phone(0).type("aq1", "of the first game");
    game.goTo("answers", "a");
    game.press({ type: "restart" });
    game.room.cutHost();
    hostBack(game);
    reopened(game, 0);
    expect(phoneHandedIn(game.phone(0).model)).toBeNull();
  });
});

describe("5 · the switch is off after a reload in the middle of a game", () => {
  it("the round under way ends as it was begun: one sheet, shut, with a receipt; the next round has none", async () => {
    const game = await onFirst();
    game.phone(0).type("aq1", "one");
    game.reload({ earlierAnswers: "off" });
    game.settle();
    game.next();
    expect(game.online.sheet).toMatchObject({ key: "s1", asked: ["aq1", "aq2"] });
    game.phone(0).type("aq1", "two");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "two" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
    game.goTo("question", "bq1");
    expect(game.online.sheet).toBeUndefined();
    expect(game.room.sent("show").at(-1)?.show).not.toHaveProperty("round");
  });

  it("after the round was left, a phone that reloads is still told", async () => {
    const game = await onFirst();
    game.phone(0).type("aq1", "one");
    leaveRound(game);
    game.reload({ earlierAnswers: "off" });
    reopened(game, 0);
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
  });

  it("the switch comes on in the middle: the round under way stays without a sheet to its end, the next has one", async () => {
    const game = await onFirst(1, { earlierAnswers: "off" });
    game.reload({ earlierAnswers: "round" });
    game.settle();
    game.next();
    game.reload({ earlierAnswers: "round" });
    game.settle();
    game.next();
    expect([game.screen, game.online.sheet]).toEqual(["question aq3", undefined]);
    game.goTo("question", "bq1");
    expect(game.online.sheet).toMatchObject({ round: "b" });
  });

  it("a room that can no longer keep a sheet is sent no receipt", async () => {
    const game = await onFirst();
    leaveRound(game);
    const receipts = game.room.sent("receipt").length;
    game.room.cutHost();
    game.room.isBeforeSheets = true;
    hostBack(game);
    expect(game.room.sent("receipt")).toHaveLength(receipts);
  });
});

describe("6 · Back inside a round", () => {
  /** On question 2, asked on the round's second sheet: question 1 was closed by going back to the rules. */
  async function onSecondSheet(): Promise<RoundGame> {
    const game = await onFirst();
    game.phone(0).type("aq1", "one");
    game.back();
    game.next();
    game.next();
    expect([game.screen, game.online.sheet?.key]).toEqual(["question aq2", "s2"]);
    game.phone(0).type("aq2", "two");
    return game;
  }

  it("to a question closed before: the one on show is open again afterwards, with its answer", async () => {
    const game = await onSecondSheet();
    game.back();
    expect([game.screen, game.online.phase]).toEqual(["question aq1", "revealed"]);
    expect(game.room.sent("lock").at(-1)).not.toHaveProperty("last");
    game.next();
    expect([game.screen, game.online.phase, game.online.sheet?.key]).toEqual(["question aq2", "open", "s2"]);
    expect(phoneAnswerView(game.phone(0).model, "aq2")).toMatchObject({ state: "saved", given: { text: "two" } });
    game.phone(0).type("aq2", "two!");
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "one", aq2: "two!" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
  });

  it.each([["a jump to the answers", "answers"], ["a jump into the next round", "rules"]])("from the closed question %s leaves the round (E3): the sheet is shut and handed in", async (_name, screen) => {
    const game = await onSecondSheet();
    game.back();
    game.goTo(screen, screen === "rules" ? "b" : "a");
    expect(game.screen).toBe(screen);
    expect(game.online).toMatchObject({ phase: "revealed", sheet: { key: "s2", shut: true } });
    expect(game.online.open).toBeUndefined();
    game.goTo("answers", "a");
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
    expect(game.counted(0)).toEqual({ aq1: "one", aq2: "two" });
  });

  it("from the closed question Back out of the round, with a second press while it waits: one move, and the rest is asked on a new sheet (§8)", async () => {
    const game = await onSecondSheet();
    game.back();
    game.press({ type: "back" });
    game.press({ type: "next" });
    game.settle();
    expect(game.screen).toBe("rules");
    game.goTo("question", "aq2");
    expect(game.online.phase).toBe("revealed");
    game.next();
    expect([game.screen, game.online.phase, game.online.sheet?.key]).toEqual(["question aq3", "open", "s3"]);
  });

  it("a phone that drops while the closed question is on the screen loses nothing it was told is saved", async () => {
    const game = await onSecondSheet();
    game.press({ type: "back" });
    while (game.room.state !== "locked") game.room.letThrough(1);
    game.phone(0).type("aq2", "two, changed as the host went back");
    game.settle();
    expect(game.screen).toBe("question aq1");
    reopened(game, 0);
    game.goTo("answers", "a");
    expect(game.counted(0)).toEqual({ aq1: "one", aq2: "two, changed as the host went back" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 1 });
  });

  it.each(["typed offline", "typed on a live link"])("a change to the live sheet %s while the closed question is on the screen is not late: it goes out when the sheet is back", async (when) => {
    const game = await onSecondSheet();
    game.back();
    expect(game.screen).toBe("question aq1");
    if (when === "typed offline") game.phone(0).drop();
    game.phone(0).type("aq2", "meanwhile");
    if (when === "typed offline") game.phone(0).connect();
    game.settle();
    expect(phoneLateBefore(game.phone(0).model)).toEqual([]);
    // The page has shown what it was given to show: nothing of this change.
    game.phone(0).input({ type: "lateShown" });
    game.next();
    expect(phoneAnswerView(game.phone(0).model, "aq2")).toMatchObject({ state: "saved", given: { text: "meanwhile" } });
    leaveRound(game);
    expect(game.counted(0)).toEqual({ aq1: "one", aq2: "meanwhile" });
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", late: [] });
  });

  it("the whole round's own screen is always left for good", async () => {
    const game = await RoundGame.open([pyramid("p"), written("b", 1)], 1);
    game.goTo("pyramid");
    game.back();
    expect(game.room.sent("lock").at(-1)).toMatchObject({ last: true });
  });
});

describe("8 · a phone that reloads once the round is shut", () => {
  it("lists every question of the round, by number, with its answer — also in a round longer than the window", async () => {
    const game = await onFirst(1, {}, [written("a", 30, "Which river?"), written("b", 1)]);
    for (let no = 1; no <= 30; no += 1) {
      game.room.now += 5_000;
      if (no % 3 !== 0) game.phone(0).type(`aq${String(no)}`, `answer ${String(no)}`);
      if (no < 30) game.next();
    }
    leaveRound(game);
    const before = phoneRound(game.phone(0).model);
    expect(before).toHaveLength(30);
    reopened(game, 0);
    expect(phoneRound(game.phone(0).model)).toEqual(before);
    expect(phoneHandedIn(game.phone(0).model)).toMatchObject({ state: "held", sent: 20 });
    // The pictures after it do not carry the list again, and take nothing from it.
    game.goTo("answer", "aq1");
    expect(phoneRound(game.phone(0).model)).toEqual(before);
  });
});

describe("9 · a set without a seat", () => {
  it("a team whose phone leaves the game keeps the answers the host held for it", async () => {
    const game = await onFirst(2);
    game.phone(0).type("aq1", "right");
    game.next();
    expect(game.counted(0)).toEqual({ aq1: "right" });
    const team = game.teamId(0);
    game.phone(0).input({ type: "leave" });
    game.settle();
    leaveRound(game);
    expect(onlineOf(game.state)?.sheets[team]?.answers).toEqual({ aq1: { type: "open", text: "right" } });
    game.goTo("score", "a");
    expect(game.state.scores["a"]?.[team]).toBe(1);
  });
});
