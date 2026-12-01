// The shootout's rules (TIEBREAK-PLAN §4, §5.2): closest number wins, a question counts only when every
// team still in is marked, knock-outs with three teams or more, the order of the podium, and which of
// its screens the game shows as things stand.
import { describe, expect, it } from "vitest";
import { finalStandingsOf, closest, isShootoutDecided, shootersAt, shootoutOrder, shootoutOutcome } from "../src/game/shootout.ts";
import type { GameAction, GameState, ShootMark } from "../src/game/state.ts";
import { peekNext, step } from "../src/game/step.ts";
import { at, newGame, screenNames, tiebreakGame, tiebreakQuestion } from "./helpers.ts";

const play = (state: GameState, ...actions: (GameAction | "next" | "back")[]): GameState => actions.reduce((game, action) => step(game, typeof action === "string" ? { type: action } : action), state);

/** One round, a tiebreak of three Number questions (1989, 206, 88) and `teams` teams with these points. */
function level(points: readonly number[], tiebreak = [tiebreakQuestion(1, 1989), tiebreakQuestion(2, 206), tiebreakQuestion(3, 88)]): GameState {
  const game = tiebreakGame([1], tiebreak, points.length);
  return play(game, ...points.map((value, index): GameAction => ({ type: "setScore", roundId: "r1", teamId: `t${String(index + 1)}`, value })));
}

/** Marks of one question, team by team: `{ t1: 1990, t2: false }`. */
function mark(state: GameState, questionId: string, marks: Readonly<Record<string, ShootMark>>): GameState {
  return play(state, ...Object.entries(marks).map(([teamId, value]): GameAction => ({ type: "shootMark", questionId, teamId, value })));
}

/** Jumps to a screen by its name in {@link screenNames}, e.g. `"shootout-answer tb2"`. */
function jumpTo(state: GameState, name: string): GameState {
  return step(state, { type: "jump", index: screenNames(state).indexOf(name) });
}

const ranks = (state: GameState): string[] => finalStandingsOf(state).map((line) => `${String(line.rank)}:${line.team.id}`);

describe("closest number", () => {
  it("the closest wins; teams equally close all win; decimals and negatives are measured exactly to 3 decimals", () => {
    expect([...closest(1989, { t1: 1990, t2: 2000, t3: 1900 })]).toEqual(["t1"]);
    expect([...closest(1989, { t1: 1988, t2: 1990, t3: 1900 })]).toEqual(["t1", "t2"]);
    // 0.1 and 0.5 are both 0.2 from 0.3, whatever floating point says.
    expect([...closest(0.3, { t1: 0.1, t2: 0.5 })]).toEqual(["t1", "t2"]);
    expect([...closest(-40, { t1: -38, t2: 40, t3: -45 })]).toEqual(["t1"]);
  });

  it("no answer never wins; nobody answering means nobody wins", () => {
    expect([...closest(10, { t1: false, t2: 1000 })]).toEqual(["t2"]);
    expect(closest(10, { t1: false, t2: false }).size).toBe(0);
    expect(closest(10, {}).size).toBe(0);
  });
});

describe("the outcome", () => {
  it("two teams level: the closest wins at once; the order puts it first, the points stay level", () => {
    const game = mark(level([5, 5, 2]), "tb1", { t1: 1990, t2: 2000 });
    const outcome = shootoutOutcome(game);
    expect(outcome.contenders).toEqual(["t1", "t2"]);
    expect(outcome.rows).toEqual([{ questionId: "tb1", inBefore: ["t1", "t2"], scored: ["t1"], out: [], counted: true }]);
    expect([outcome.winner, outcome.alive, outcome.ranOut]).toEqual(["t1", ["t1"], false]);
    expect(shootoutOrder(game)).toEqual([["t1"], ["t2"]]);
    expect(ranks(game)).toEqual(["1:t1", "2:t2", "3:t3"]);
    expect(finalStandingsOf(game).map((line) => line.total)).toEqual([5, 5, 2]);
  });

  it("a question half marked does not count: nobody wins, nobody is out", () => {
    const game = mark(level([5, 5]), "tb1", { t1: 1989 });
    expect(shootoutOutcome(game).rows[0]?.counted).toBe(false);
    expect(shootoutOutcome(game).winner).toBeNull();
    expect(shootoutOutcome(game).alive).toEqual(["t1", "t2"]);
  });

  it("all teams scoring, or none, keeps everyone in; the next question decides", () => {
    const game = mark(mark(level([5, 5]), "tb1", { t1: 1988, t2: 1990 }), "tb2", { t1: false, t2: false });
    expect(shootoutOutcome(game).winner).toBeNull();
    const decided = mark(game, "tb3", { t1: 80, t2: false });
    expect(shootoutOutcome(decided).winner).toBe("t1");
  });

  it("three teams: those that miss while two or more score are out; the rest play on", () => {
    const first = mark(level([5, 5, 5]), "tb1", { t1: 1989, t2: 1989, t3: 1900 });
    expect(shootoutOutcome(first).rows[0]).toMatchObject({ scored: ["t1", "t2"], out: ["t3"] });
    expect(shootersAt(first, "tb2")).toEqual(["t1", "t2"]);
    const second = mark(first, "tb2", { t1: 200, t2: 210 });
    expect(shootoutOutcome(second).winner).toBe("t2");
    // Winner, then the team in on the deciding question, then the team out before.
    expect(shootoutOrder(second)).toEqual([["t2"], ["t1"], ["t3"]]);
    expect(ranks(second)).toEqual(["1:t2", "2:t1", "3:t3"]);
  });

  it("teams out on the same question share their place", () => {
    const first = mark(level([5, 5, 5, 5]), "tb1", { t1: 1989, t2: 1989, t3: 1900, t4: false });
    const second = mark(first, "tb2", { t1: 206, t2: 0 });
    expect(shootoutOrder(second)).toEqual([["t1"], ["t2"], ["t3", "t4"]]);
    expect(ranks(second)).toEqual(["1:t1", "2:t2", "3:t3", "3:t4"]);
  });

  it("used up still level: it ran out, the teams still in share first place", () => {
    const game = mark(mark(mark(level([5, 5]), "tb1", { t1: 1, t2: 1 }), "tb2", { t1: 2, t2: 2 }), "tb3", { t1: false, t2: false });
    const outcome = shootoutOutcome(game);
    expect([outcome.winner, outcome.ranOut, outcome.alive]).toEqual([null, true, ["t1", "t2"]]);
    expect(ranks(game)).toEqual(["1:t1", "1:t2"]);
  });

  it("the last question left unmarked has not used the questions up: it decided nothing", () => {
    const open = mark(mark(mark(level([5, 5]), "tb1", { t1: 1, t2: 1 }), "tb2", { t1: 2, t2: 2 }), "tb3", { t1: false });
    expect(shootoutOutcome(open)).toMatchObject({ winner: null, ranOut: false, alive: ["t1", "t2"] });
  });

  it("ranks by points, then by the shootout: a tiebreak point given after a run-out keeps the knock-outs right", () => {
    const first = mark(level([5, 5, 5]), "tb1", { t1: 1989, t2: 1989, t3: 0 });
    const ranOut = mark(mark(first, "tb2", { t1: 1, t2: 1 }), "tb3", { t1: 1, t2: 1 });
    expect(shootoutOutcome(ranOut).ranOut).toBe(true);
    expect(ranks(ranOut)).toEqual(["1:t1", "1:t2", "3:t3"]);
    expect(ranks(play(ranOut, { type: "pickWinner", teamId: "t2" }))).toEqual(["1:t2", "2:t1", "3:t3"]);
    // The out team's pick does not lift it over the teams still in.
    expect(ranks(play(ranOut, { type: "pickWinner", teamId: "t3" }))).toEqual(["1:t1", "1:t2", "3:t3"]);
    const bonus = play(ranOut, { type: "addBonus", teamId: "t2", by: 1 });
    expect(ranks(bonus)).toEqual(["1:t2", "2:t1", "3:t3"]);
  });

  it("a score fix that ends the tie ends the shootout: no contenders, no order", () => {
    const game = mark(level([5, 5]), "tb1", { t1: 1990, t2: 2000 });
    const fixed = play(game, { type: "setScore", roundId: "r1", teamId: "t2", value: 6 });
    expect(shootoutOutcome(fixed)).toMatchObject({ contenders: [], rows: [], winner: null });
    expect(shootoutOrder(fixed)).toEqual([]);
    expect(ranks(fixed)).toEqual(["1:t2", "2:t1"]);
  });

  it("a score fix that makes a NEW contender leaves the questions it has no mark on uncounted", () => {
    const game = mark(level([5, 5, 4]), "tb1", { t1: 1990, t2: 2000 });
    expect(shootoutOutcome(game).winner).toBe("t1");
    const fixed = play(game, { type: "setScore", roundId: "r1", teamId: "t3", value: 5 });
    expect(shootoutOutcome(fixed)).toMatchObject({ contenders: ["t1", "t2", "t3"], winner: null });
    expect(shootoutOutcome(fixed).rows[0]?.counted).toBe(false);
  });

  it("right/wrong questions: the `true` marks score", () => {
    const game = level([5, 5, 5], [tiebreakQuestion(1, null), tiebreakQuestion(2, null)]);
    const first = mark(game, "tb1", { t1: true, t2: true, t3: false });
    expect(shootoutOutcome(first).alive).toEqual(["t1", "t2"]);
    expect(shootoutOutcome(mark(first, "tb2", { t1: false, t2: true })).winner).toBe("t2");
  });

  it("while skipped no question decides; knock-outs stand", () => {
    const first = mark(level([5, 5, 5]), "tb1", { t1: 1989, t2: 1989, t3: 0 });
    const decided = mark(first, "tb2", { t1: 206, t2: 0 });
    const skipped = { ...decided, shootout: { marks: decided.shootout?.marks ?? {}, skipped: true as const } };
    expect(shootoutOutcome(skipped)).toMatchObject({ winner: null, alive: ["t1", "t2"], ranOut: false });
    expect(isShootoutDecided(skipped)).toBe(false);
  });
});

describe("which shootout screens are shown", () => {
  it("the shootout comes after the last round only when first place is shared; nobody level = today's game", () => {
    const shared = jumpTo(level([5, 5, 2]), "board r1");
    expect(at(play(shared, "next"))).toBe("shootout tb");
    expect(at(play(shared, "next", "next"))).toBe("shootout-question tb1");
    const clear = jumpTo(level([6, 5, 2]), "board r1");
    expect(at(play(clear, "next"))).toBe("final");
    // Places 2–3 level: nothing to settle.
    expect(at(play(jumpTo(level([6, 5, 5]), "board r1"), "next"))).toBe("final");
  });

  it("a deciding question leads to the final; Back goes to it, and a changed mark opens the shootout again", () => {
    const answer = play(jumpTo(level([5, 5]), "shootout-answer tb1"), { type: "shootMark", questionId: "tb1", teamId: "t1", value: 1990 }, { type: "shootMark", questionId: "tb1", teamId: "t2", value: 2000 });
    const revealed = play(answer, "next");
    expect(at(revealed)).toBe("shootout-answer tb1 revealed");
    expect(at(peekNext(revealed))).toBe("final");
    const final = play(revealed, "next");
    expect(at(final)).toBe("final");
    const back = play(final, "back");
    expect(at(back)).toBe("shootout-answer tb1 revealed");
    const changed = play(back, { type: "shootMark", questionId: "tb1", teamId: "t2", value: 1990 });
    expect(at(play(changed, "next"))).toBe("shootout-question tb2");
  });

  it("used up still level: the tie screen; a pick there does not hide it (pick, next, back → tie)", () => {
    const game = mark(mark(mark(level([5, 5]), "tb1", { t1: 1, t2: 1 }), "tb2", { t1: 2, t2: 2 }), "tb3", { t1: false, t2: false });
    const last = play(jumpTo(game, "shootout-answer tb3"), "next");
    const tie = play(last, "next");
    expect(at(tie)).toBe("tie");
    const picked = play(tie, { type: "pickWinner", teamId: "t1" });
    expect(at(play(picked, "next"))).toBe("final");
    expect(at(play(picked, "next", "back"))).toBe("tie");
  });

  it("without a tiebreak the tie stays as today: pick, next, back → tie", () => {
    const game = play(newGame([1]), { type: "setScore", roundId: "r1", teamId: "t1", value: 3 }, { type: "setScore", roundId: "r1", teamId: "t2", value: 3 });
    const tie = play(step(game, { type: "jump", index: 7 }), "next");
    expect(at(tie)).toBe("tie");
    const picked = play(tie, { type: "pickWinner", teamId: "t2" });
    expect(at(play(picked, "next", "back"))).toBe("tie");
  });

  it("a score fix that ends the tie passes the shootout over, also from the middle of it", () => {
    const onQuestion = jumpTo(level([5, 5]), "shootout-question tb1");
    expect(at(onQuestion)).toBe("shootout-question tb1");
    const fixed = play(onQuestion, { type: "setScore", roundId: "r1", teamId: "t1", value: 7 });
    expect(at(play(fixed, "next"))).toBe("final");
    expect(at(play(fixed, "back"))).toBe("board r1");
  });

  it("a tiebreak without a question it can play has no shootout: the tie screen as today", () => {
    const game = level([5, 5], [{ ...tiebreakQuestion(1, 1989), prompt: " " }, { id: "tb2", kind: "text", prompt: "Unfinished", answer: { type: "number" } }]);
    expect(screenNames(game).some((name) => name.startsWith("shootout"))).toBe(false);
    expect(at(play(jumpTo(game, "board r1"), "next"))).toBe("tie");
  });
});
