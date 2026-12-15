// The Golden pyramid played alone (SOLO-PLAN SP-01, SOLO-SPEC §8 P3, P4, P8): its one screen takes the lists of its four
// questions, leaving it or its time running out makes all four final, each answer is marked on its own on the score
// screen, the round's points are 1 an answer marked right, saved games keep answers and marks — and one saved by 0.65.0
// past the pyramid keeps it by hand. A game of teams plays the pyramid as before.
import fc from "fast-check";
import { type Given, soloRoundPoints } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { type SavedGame, restingTimer, restore, toSaved } from "../src/game/save.ts";
import { cleanScore, roundScore } from "../src/game/scores.ts";
import { answerOf, isLocked, isScoredFromMarks, itemMarksOf } from "../src/game/solo.ts";
import { askedOn, takesAnswer, unmarkedHere } from "../src/game/solo-screen.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { at, screenNames } from "./helpers.ts";
import { QUIZ, goTo, move, moves, soloGame, typed } from "./solo-quiz.ts";

const list = (...items: string[]): Given => ({ type: "list", items });
const give = (questionId: string, given: unknown): GameAction => ({ type: "soloAnswer", questionId, given: given as Given });
const mark = (questionId: string, item: unknown, right = true): GameAction => ({ type: "soloMark", questionId, right, item: item as number });
/** What storage gives back: the saved value through JSON. */
const stored = (state: GameState): SavedGame => JSON.parse(JSON.stringify(toSaved(state))) as SavedGame;

/** On the pyramid's screen: p1 "Item 0" (right); p2 "item 0 ", "Rome" (right, to mark); p3 "x", "X", "" (to mark, twice, empty). */
function typedIn(): GameState {
  return moves(goTo(soloGame(), "pyramid r3"), give("p1", list("Item 0")), give("p2", list("item 0 ", "Rome")), give("p3", list("x", "X", "")));
}

describe("the pyramid's one screen takes the four lists (P2, P3)", () => {
  it("every question of the round is asked there, and only there; each list is kept as typed, one text an answer", () => {
    const game = typedIn();
    expect(askedOn(game, game.index, QUIZ)).toEqual(["p1", "p2", "p3", "p4"]);
    expect(["p1", "p2", "p3", "p4"].map((id) => takesAnswer(game, id, QUIZ))).toEqual([true, true, true, true]);
    expect([answerOf(game, "p1"), answerOf(game, "p2"), answerOf(game, "p3")]).toEqual([list("Item 0"), list("item 0 ", "Rome"), list("x", "X", "")]);
    for (const name of ["rules r3", "answer p1", "score r3"]) expect(takesAnswer(goTo(game, name), "p1", QUIZ)).toBe(false);
  });

  it("never more texts than the question asks for: extra ones dropped, missing ones empty, each cut to the answer's length", () => {
    const pyramid = goTo(soloGame(), "pyramid r3");
    expect(answerOf(move(pyramid, give("p2", list("a", "b", "c", "d"))), "p2")).toEqual(list("a", "b"));
    expect(answerOf(move(pyramid, give("p4", list("", "b"))), "p4")).toEqual(list("", "b", "", ""));
    expect(answerOf(move(pyramid, give("p1", list("y".repeat(400)))), "p1")).toEqual(list("y".repeat(300)));
  });

  it("only empty texts clear the list; the same list changes nothing; a changed one is kept", () => {
    const game = typedIn();
    expect(answerOf(move(game, give("p1", list(" ", ""))), "p1")).toBeUndefined();
    expect(move(game, give("p2", list("item 0 ", "Rome")))).toBe(game);
    expect(answerOf(move(game, give("p2", list("item 0 ", "Paris"))), "p2")).toEqual(list("item 0 ", "Paris"));
  });

  it("refuses a wrong shape: no list, texts that are not all strings, another type, a question of another round", () => {
    const pyramid = goTo(soloGame(), "pyramid r3");
    for (const wrong of [{ type: "list" }, { type: "list", items: "a" }, { type: "list", items: ["a", 1] }, { type: "list", items: [null] }, typed("a"), ["a"], "a", 5]) {
      expect(move(pyramid, give("p1", wrong))).toBe(pyramid);
    }
    expect(move(pyramid, give("q4", typed("Paris")))).toBe(pyramid);
  });

  it("leaving the screen makes all four final, also with nothing typed; going back opens none", () => {
    const left = move(typedIn(), { type: "next" });
    expect(at(left)).not.toBe("pyramid r3");
    expect(["p1", "p2", "p3", "p4"].map((id) => isLocked(left, id))).toEqual([true, true, true, true]);
    const back = move(left, { type: "back" });
    expect(at(back)).toBe("pyramid r3");
    expect(takesAnswer(back, "p4", QUIZ)).toBe(false);
    expect(move(back, give("p4", list("a")))).toBe(back);
    // A jump past the pyramid makes its questions final too.
    expect(isLocked(goTo(soloGame(), "score r3"), "p2")).toBe(true);
  });

  it("its time running out makes all four final: the four questions' times added up", () => {
    const started = move(typedIn(), { type: "timerStart" });
    const late = move(started, { type: "tick", ms: 40_000 });
    expect(late.timer.status).toBe("cue");
    expect(["p1", "p2", "p3", "p4"].map((id) => isLocked(late, id))).toEqual([true, true, true, true]);
    expect(move(late, give("p4", list("a")))).toBe(late);
    expect(isLocked(move(started, { type: "tick", ms: 39_000 }), "p1")).toBe(false);
  });
});

describe("marks, one per answer, and the round's points (P4, P5)", () => {
  const onScore = (): GameState => goTo(typedIn(), "score r3");

  it("waits for each typed answer that is not a perfect match; 'next' is held until each has a mark", () => {
    const game = onScore();
    expect(isScoredFromMarks(game, "r3", QUIZ)).toBe(true);
    expect(unmarkedHere(game, QUIZ)).toEqual(["p2", "p3"]);
    const held = move(game, { type: "next", wide: true });
    expect([held.index, held.soloNudge]).toEqual([game.index, 1]);
    const marked = moves(game, mark("p2", 1, false), mark("p3", 0));
    expect(unmarkedHere(marked, QUIZ)).toEqual([]);
    expect(at(move(marked, { type: "next", wide: true }))).toBe("board r3");
  });

  it("1 point an answer marked right: p1 and p2's first proposed right, then the person's marks", () => {
    const game = onScore();
    expect(roundScore(game, "r3", "t1")).toBe(2);
    const marked = moves(game, mark("p2", 1), mark("p3", 0));
    expect(itemMarksOf(marked, "p2")).toEqual([null, true]);
    expect(itemMarksOf(marked, "p3")).toEqual([true, null, null]);
    expect(roundScore(marked, "r3", "t1")).toBe(4);
    // The person may also take back a proposal.
    expect(roundScore(move(marked, mark("p1", 0, false)), "r3", "t1")).toBe(3);
  });

  it("refuses a mark the app fixes (empty, typed twice), the same mark, an item a list does not have, and an item on a question answered alone", () => {
    const game = onScore();
    for (const item of [1, 2, 3, -1, 0.5, "0", undefined, null]) expect(move(game, mark("p3", item))).toBe(game);
    expect(move(game, mark("p4", 0))).toBe(game);
    const once = move(game, mark("p2", 1));
    expect(move(once, mark("p2", 1))).toBe(once);
    const standard = goTo(game, "score r1");
    expect(move(standard, mark("q4", 0))).toBe(standard);
    // Only on the round's own score screen.
    const elsewhere = goTo(game, "board r3");
    expect(move(elsewhere, mark("p2", 1))).toBe(elsewhere);
  });

  it("leaving the score screen closes the round: the marks are frozen, proposals made marks, fixed answers without", () => {
    const closed = moves(onScore(), mark("p2", 1, false), mark("p3", 0), { type: "next", wide: true });
    expect(closed.solo?.closed).toContain("r3");
    expect(closed.solo?.itemMarks).toEqual({ p1: [true], p2: [true, false], p3: [true, null, null] });
    expect(roundScore(closed, "r3", "t1")).toBe(3);
    const back = move(closed, { type: "back", wide: true });
    expect(at(back)).toMatch(/^score r3/);
    expect(move(back, mark("p2", 1))).toBe(back);
  });
});

describe("saved games (P8)", () => {
  it("answers and marks of a list come back through JSON, version 1; the exported file keeps them the same way", () => {
    const game = move(goTo(typedIn(), "score r3"), mark("p2", 1));
    const saved = toSaved(game);
    expect(saved.v).toBe(1);
    expect(saved.solo?.itemMarks).toEqual({ p2: [null, true] });
    expect(restore(soloGame(), stored(game), QUIZ)).toEqual(game);
  });

  it("drops a wrong shape: marks of a list that are no list or hold other values, marks on another kind of question; extra ones cut", () => {
    const game = goTo(typedIn(), "score r3");
    const saved = stored(game);
    const damaged = { ...saved, solo: { ...saved.solo, answers: { ...saved.solo?.answers, p4: list("a", "b", "c", "d", "e") }, marks: { p2: true }, itemMarks: { p1: true, p2: [null, true, false], p3: [1, null, null], q4: [true], p4: [null, null] } } };
    const back = restore(soloGame(), damaged, QUIZ);
    expect(back.solo?.itemMarks).toEqual({ p2: [null, true] });
    expect(back.solo?.marks).toEqual({});
    expect(answerOf(back, "p4")).toEqual(list("a", "b", "c", "d"));
  });

  it("a game saved by 0.65.0 past the pyramid's screen, its questions not final, keeps the round by hand with its points", () => {
    // What 0.65.0 saved: the pyramid by hand, its points typed, no answers, no lock of its questions.
    const old = stored(goTo(soloGame(), "answer p2"));
    const saved = { ...old, scores: { r3: { t1: 7 } }, solo: { answers: {}, marks: {}, ...old.solo, locked: (old.solo?.locked ?? []).filter((id) => !id.startsWith("p")) } };
    const back = restore(soloGame(), saved, QUIZ);
    expect(back.solo?.byHand).toContain("r3");
    expect(isScoredFromMarks(back, "r3", QUIZ)).toBe(false);
    expect(isLocked(back, "p1")).toBe(false);
    const score = goTo(back, "score r3");
    expect(roundScore(move(score, { type: "setScore", roundId: "r3", teamId: "t1", value: 6 }), "r3", "t1")).toBe(6);
    // Also with no points entered yet, and when it is on the pyramid's screen with the time run out.
    expect(restore(soloGame(), { ...saved, scores: {} }, QUIZ).solo?.byHand).toEqual(["r3"]);
    const timedOut = stored(move(move(goTo(soloGame(), "pyramid r3"), { type: "timerStart" }), { type: "tick", ms: 40_000 }));
    const unlocked = { ...timedOut, solo: { answers: {}, marks: {}, ...timedOut.solo, locked: [] } };
    expect(restore(soloGame(), unlocked, QUIZ).solo?.byHand).toEqual(["r3"]);
  });

  it("a game saved by this build past the pyramid is scored from its marks; one still on the pyramid's screen takes answers", () => {
    const left = goTo(typedIn(), "answer p2");
    const back = restore(soloGame(), stored(left), QUIZ);
    expect(back.solo?.byHand).toBeUndefined();
    expect(isScoredFromMarks(back, "r3", QUIZ)).toBe(true);
    expect(answerOf(back, "p2")).toEqual(list("item 0 ", "Rome"));
    const on = restore(soloGame(), stored(typedIn()), QUIZ);
    expect(takesAnswer(on, "p4", QUIZ)).toBe(true);
    // A save of 0.65.0 on the pyramid's screen, time still running: nothing was played on paper yet.
    expect(restore(soloGame(), stored(goTo(soloGame(), "pyramid r3")), QUIZ).solo?.byHand).toBeUndefined();
  });
});

describe("a game of two teams plays the pyramid as before (P9)", () => {
  it("no answers taken, nothing locked, points typed by hand", () => {
    const pyramid = goTo(soloGame(2), "pyramid r3");
    expect(askedOn(pyramid, pyramid.index, QUIZ)).toEqual([]);
    expect(move(pyramid, give("p1", list("Item 0")))).toBe(pyramid);
    const passed = move(pyramid, { type: "next" });
    expect(passed.solo).toBeUndefined();
    expect(isScoredFromMarks(passed, "r3", QUIZ)).toBe(false);
    const score = goTo(passed, "score r3");
    expect(move(score, mark("p1", 0))).toBe(score);
    expect(roundScore(move(score, { type: "setScore", roundId: "r3", teamId: "t2", value: 6 }), "r3", "t2")).toBe(6);
  });
});

describe("pyramid properties", () => {
  const NAMES = screenNames(soloGame());
  const id = fc.constantFrom("p1", "p2", "p3", "p4", "q4");
  const text = fc.oneof(fc.constantFrom("Item 0", " item 1", "ITEM 0", "Rome", "", " "), fc.string({ maxLength: 5 }));
  const action: fc.Arbitrary<GameAction> = fc.oneof(
    { weight: 6, arbitrary: fc.record({ type: fc.constant("soloAnswer" as const), questionId: id, given: fc.array(text, { maxLength: 6 }).map((items): Given => ({ type: "list", items })) }) },
    { weight: 4, arbitrary: fc.record({ type: fc.constant("soloMark" as const), questionId: id, right: fc.boolean(), item: fc.integer({ min: -1, max: 4 }) }) },
    { weight: 2, arbitrary: fc.constantFrom<GameAction>({ type: "next", wide: true }, { type: "back", wide: true }, { type: "timerStart" }, { type: "tick", ms: 20_000 }) },
    { weight: 2, arbitrary: fc.constantFrom("pyramid r3", "score r3", "board r3", "answer p3").map((name): GameAction => ({ type: "jump", index: NAMES.indexOf(name) })) },
  );

  it("the pyramid's score is its points from the marks once its score screen is reached; final answers and closed marks never change; a save comes back the same", () => {
    fc.assert(fc.property(fc.array(action, { minLength: 3, maxLength: 40 }), (actions) => {
      let state = goTo(soloGame(), "pyramid r3");
      for (const one of actions) {
        const before = state;
        state = move(state, one);
        for (const locked of before.solo?.locked ?? []) expect(answerOf(state, locked)).toEqual(answerOf(before, locked));
        if (before.solo?.closed?.includes("r3") === true) expect(state.solo?.itemMarks).toEqual(before.solo.itemMarks);
        const round = QUIZ.rounds.get("r3");
        const points = round && soloRoundPoints(round, state.solo?.answers ?? {}, state.solo?.marks ?? {}, QUIZ.rules, state.solo?.itemMarks);
        if (state.index >= NAMES.indexOf("score r3")) expect(roundScore(state, "r3", "t1")).toBe(cleanScore(points ?? Number.NaN));
        for (const marks of Object.values(state.solo?.itemMarks ?? {})) expect(marks.length).toBeLessThanOrEqual(4);
      }
      // The count of refused presses is never saved; the clock rests while the page is closed.
      expect(restore(soloGame(), stored(state), QUIZ)).toEqual({ ...state, soloNudge: undefined, timer: restingTimer(state.timer) });
    }), { numRuns: 200 });
  });
});
