// Playing alone after the third code review of 2026-12-08 (DECISIONS "Playing alone, after the third review"): a quiz
// edited between two sessions of a solo game. The save names the screen it was on, so the game goes on there and no
// question it never showed becomes final; a save that cannot name it trusts only what was stored; a closed round never
// holds "next" and keeps the points it was given. Someone who edits the quiz sees every answer in the editor: after an
// edit nothing is left to hide, only to keep.
import fc from "fast-check";
import type { Answer, Question, QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { createGame } from "../src/game/create.ts";
import { restore, toSaved } from "../src/game/save.ts";
import { roundIds, roundScore } from "../src/game/scores.ts";
import { type SoloQuiz, answerOf, isClosed, isLocked, isScoredFromMarks, markOf, soloQuiz } from "../src/game/solo.ts";
import { markingRound, takesAnswer, unmarkedHere } from "../src/game/solo-screen.ts";
import { scoreIndex } from "../src/game/solo-step.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { at, deepFreeze, screenNames } from "./helpers.ts";
import { QUIZ, goTo, pick, soloFile, soloGame } from "./solo-quiz.ts";

/** What storage gives back: the saved value through JSON. */
const stored = (state: GameState): Record<string, unknown> => JSON.parse(JSON.stringify(toSaved(state))) as Record<string, unknown>;
const q = (id: string, value: Answer, points?: number): Question => ({ id, kind: "text", prompt: `${id}?`, answer: value, ...(points === undefined ? {} : { points: { value: points } }) });
const r = (id: string, questions: readonly Question[]): Round => ({ id, kind: "standard", name: id, defaults: { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions });
const fileOf = (rounds: readonly Round[]): QuizFile => ({ ...soloFile(), quiz: { ...soloFile().quiz, id: "edited", rounds } });
const gameOf = (file: QuizFile): GameState => deepFreeze(createGame(file, { teamName: (n) => `Team ${String(n)}` }));
const quizOf = (file: QuizFile): SoloQuiz => soloQuiz(file.quiz, "en");
const play = (state: GameState, quiz: SoloQuiz, ...actions: GameAction[]): GameState => actions.reduce((game, action) => deepFreeze(step(game, action, undefined, quiz)), state);
const jump = (state: GameState, name: string): GameAction => ({ type: "jump", index: screenNames(state).indexOf(name) });
/** A save of an older build, or one whose screen cannot be named: `solo` without `at`. */
const withoutAt = (saved: Record<string, unknown>): Record<string, unknown> => {
  const solo = { ...(saved["solo"] as Record<string, unknown>) };
  delete solo["at"];
  return { ...saved, solo };
};

const OPTIONS = [{ id: "a", text: "A" }, { id: "b", text: "B" }];
const choice = (id: string, points?: number): Question => q(id, { type: "choice", options: OPTIONS, correct: ["a"] }, points);
const open = (id: string, text: string): Question => q(id, { type: "open", text });

describe("a question deleted before the saved screen (finding 1, p6)", () => {
  const before = fileOf([r("R1", [choice("a1"), choice("a2"), choice("a3")]), r("R2", [choice("b1"), choice("b2"), choice("b3")])]);
  const after = fileOf([r("R1", [choice("a1"), choice("a2")]), r("R2", [choice("b1"), choice("b2"), choice("b3")])]);
  const saved = (): Record<string, unknown> => {
    const game = gameOf(before);
    return stored(play(game, quizOf(before), jump(game, "board R1"), jump(game, "question b1"), { type: "soloAnswer", questionId: "b1", given: pick("a") }));
  };

  it("goes on at the question it was on, its answer open; no later question is final", () => {
    const back = restore(gameOf(after), saved(), quizOf(after));
    expect(at(back)).toBe("question b1");
    expect(back.solo?.locked).toEqual(["a1", "a2"]);
    expect(answerOf(back, "b1")).toEqual(pick("a"));
    expect(takesAnswer(back, "b1", quizOf(after))).toBe(true);
    expect(takesAnswer(play(back, quizOf(after), jump(back, "question b2")), "b2", quizOf(after))).toBe(true);
  });

  it("a save without `at` keeps its number and makes final only what it stored", () => {
    const back = restore(gameOf(after), withoutAt(saved()), quizOf(after));
    expect(at(back)).toBe("question b3");
    expect(back.solo?.locked).toEqual(["a1", "a2"]);
    expect(isLocked(back, "b1") || isLocked(back, "b2")).toBe(false);
    expect(takesAnswer(play(back, quizOf(after), jump(back, "question b1")), "b1", quizOf(after))).toBe(true);
  });
});

describe("a whole round deleted before the saved screen (finding 1, p3)", () => {
  const R1 = r("R1", [open("o1", "x"), choice("c1")]);
  const R2 = r("R2", [open("o2", "y"), choice("c2")]);
  const R3 = r("R3", [open("o4", "z"), choice("c4")]);
  const before = fileOf([R1, R2, R3]);
  const after = fileOf([R2, R3]);
  const saved = (): Record<string, unknown> => {
    const game = gameOf(before);
    return stored(play(game, quizOf(before), jump(game, "score R1"), { type: "next" }, { type: "next" }, { type: "next" }, { type: "next" }));
  };

  it("goes on at the question it was on; the round it plays is neither closed nor scored", () => {
    expect(at(restore(gameOf(before), saved(), quizOf(before)))).toBe("question o2");
    const back = restore(gameOf(after), saved(), quizOf(after));
    expect(at(back)).toBe("question o2");
    expect([back.scores, back.solo]).toEqual([{}, undefined]);
    expect(takesAnswer(play(back, quizOf(after), jump(back, "question c2")), "c2", quizOf(after))).toBe(true);
  });

  it("a save without `at` closes and scores no round from its number alone", () => {
    const back = restore(gameOf(after), withoutAt(saved()), quizOf(after));
    expect(at(back)).toBe("question o4");
    expect([back.scores, back.solo]).toEqual([{}, undefined]);
  });
});

describe("a closed round never holds \"next\" (finding 2, p2)", () => {
  it("a typed answer an edit moved into it is marked from the proposal; the score screen lets the game on", () => {
    const before = fileOf([r("R1", [open("o1", "x"), choice("c1")]), r("R2", [open("o2", "y"), open("o3", "z")])]);
    const after = fileOf([r("R1", [open("o1", "x"), open("o2", "y")]), r("R2", [open("o3", "z")])]);
    const quiz = quizOf(before);
    let game = gameOf(before);
    game = play(game, quiz, jump(game, "question o1"), { type: "soloAnswer", questionId: "o1", given: { type: "open", text: "x" } }, jump(game, "score R1"), { type: "next" });
    game = play(game, quiz, jump(game, "question o2"), { type: "soloAnswer", questionId: "o2", given: { type: "open", text: "foo" } }, { type: "next" }, jump(game, "score R1"));
    const edited = quizOf(after);
    const back = restore(gameOf(after), stored(game), edited);
    expect([at(back), isClosed(back, "R1")]).toEqual(["score R1", true]);
    expect(unmarkedHere(back, edited)).toEqual([]);
    expect(markOf(back, "o2")).toBe(false);
    expect(roundScore(back, "R1", "t1")).toBe(1);
    const on = play(back, edited, { type: "next" }, { type: "next" }, { type: "next", wide: true });
    expect(at(on)).not.toMatch(/^score R1/);
    expect(on.soloNudge).toBeUndefined();
  });
});

describe("a closed round keeps its points (finding 3, p5)", () => {
  const R2 = r("R2", [choice("c2"), open("o2", "y")]);
  const before = fileOf([r("R1", [choice("c1", 3), open("o1", "x")]), R2]);
  const saved = (): Record<string, unknown> => {
    const game = gameOf(before);
    const quiz = quizOf(before);
    return stored(play(game, quiz, jump(game, "question c1"), { type: "soloAnswer", questionId: "c1", given: pick("a") }, jump(game, "question o1"), { type: "soloAnswer", questionId: "o1", given: { type: "open", text: "xx" } }, jump(game, "score R1"), { type: "soloMark", questionId: "o1", right: true }, jump(game, "question c2")));
  };

  it("a right option changed, an answer type changed: the round left keeps 4", () => {
    const edits = [
      fileOf([r("R1", [q("c1", { type: "choice", options: OPTIONS, correct: ["b"] }, 3), open("o1", "x")]), R2]),
      fileOf([r("R1", [open("c1", "a"), open("o1", "x")]), R2]),
      fileOf([r("R1", [choice("c1", 3), choice("o1")]), R2]),
    ];
    for (const file of edits) {
      const back = restore(gameOf(file), saved(), quizOf(file));
      expect([at(back), isClosed(back, "R1"), roundScore(back, "R1", "t1")]).toEqual(["question c2", true, 4]);
      expect(roundScore(play(back, quizOf(file), jump(back, "score R1"), { type: "next" }), "R1", "t1")).toBe(4);
    }
  });
});

describe("the saved screen (`solo.at`)", () => {
  it("is written for a game of one team, also with nothing answered; never for a game of teams", () => {
    expect(toSaved(goTo(soloGame(), "question q2")).solo).toEqual({ answers: {}, marks: {}, locked: ["q1"], at: { screen: "question", roundId: "r1", questionId: "q2" } });
    expect(toSaved(goTo(soloGame(2), "question q2"))).not.toHaveProperty("solo");
    const teams = { ...stored(goTo(soloGame(2), "question q2")), solo: { answers: {}, marks: {}, at: { screen: "title" } } };
    expect(at(restore(soloGame(2), teams, QUIZ))).toBe("question q2");
  });
});

/** Anything a stored `solo` field may hold, valid or not. */
const IDS = ["q1", "q2", "q3", "q4", "q5", "d1", "d3", "p1", "tb1", "r1", "r2", "r3", "tb", "__proto__", "constructor", "toString", "", "zz"];
const junk: fc.Arbitrary<unknown> = fc.oneof(
  fc.constantFrom(null, 1, "x", true, [], {}, IDS),
  fc.array(fc.oneof(fc.constantFrom(...IDS), fc.constantFrom(3, null)), { maxLength: 4 }),
  fc.constant({ q4: { type: "open", text: "Paris" }, q1: { type: "choice", picked: ["b", "b", "zz"] }, q5: { type: "number", text: 42 } }),
  fc.constant({ q4: true, q5: "true", q1: false }),
);
const NAMES = screenNames(soloGame());
const screenAt = (index: number): unknown => {
  const { screen, roundId, questionId, shootout } = soloGame().screens[index] ?? { screen: "gone" };
  return { screen, roundId, questionId, shootout };
};
/** A saved screen: the one at the saved number, another one, or anything. */
const savedAt = (index: number): fc.Arbitrary<unknown> => fc.oneof(fc.constant(screenAt(index)), fc.integer({ min: 0, max: NAMES.length - 1 }).map(screenAt), fc.constant(undefined), junk, fc.constant({ screen: "question", questionId: "gone" }));

describe("a stored solo game of any shape (fuzz, like the reviewer's p4)", () => {
  it("never throws; a closed round is fixed and never holds \"next\"; a trusted position closes every round it passed", () => {
    const saves = fc.integer({ min: 0, max: NAMES.length - 1 }).chain((index) => fc.record({
      index: fc.constant(index),
      scores: fc.oneof(fc.constant({}), fc.record({ r1: fc.record({ t1: fc.nat(8) }), r2: fc.record({ t1: fc.nat(3) }) })),
      timer: fc.constantFrom({ status: "done", totalMs: 10_000, leftMs: 0, cueMs: 0 }, undefined),
      solo: fc.oneof({ weight: 1, arbitrary: junk }, { weight: 9, arbitrary: fc.record({ answers: junk, marks: junk, locked: junk, byHand: junk, closed: junk, at: savedAt(index) }) }),
    }));
    fc.assert(fc.property(saves, (save) => {
      const back = restore(soloGame(), JSON.parse(JSON.stringify({ ...stored(soloGame()), ...save })), QUIZ);
      const round = markingRound(back, QUIZ);
      if (round && isClosed(back, round.id)) expect(unmarkedHere(back, QUIZ)).toEqual([]);
      const solo: unknown = save.solo;
      const isTrusted = typeof solo === "object" && solo !== null && "at" in solo && JSON.stringify(solo.at) === JSON.stringify(screenAt(back.index));
      for (const roundId of roundIds(back)) {
        if (!isScoredFromMarks(back, roundId, QUIZ)) continue;
        if (isClosed(back, roundId)) {
          for (const question of QUIZ.rounds.get(roundId)?.questions ?? []) expect(isLocked(back, question.id)).toBe(true);
          expect(back.scores[roundId]?.["t1"]).toBeDefined();
        }
        if (isTrusted && back.index > scoreIndex(back, roundId)) expect(isClosed(back, roundId)).toBe(true);
      }
    }), { numRuns: 400 });
  });
});
