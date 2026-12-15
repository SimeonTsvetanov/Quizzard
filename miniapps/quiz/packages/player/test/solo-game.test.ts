// Playing alone, the game (SOLO-PLAN SO-02, SOLO-SPEC S1–S6, S10): "Play alone", answers on the slide, marks on
// the score screen, the round's points written into `scores`, "next" held while an answer is unmarked.
import { describe, expect, it } from "vitest";
import { createScreenKinds } from "../src/game/kinds.ts";
import { isFirstShared, roundScore } from "../src/game/scores.ts";
import { answerOf, isScoredFromMarks, markOf } from "../src/game/solo.ts";
import { takesAnswer, unmarkedHere } from "../src/game/solo-screen.ts";
import { type GameState, isSolo } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { at, deepFreeze } from "./helpers.ts";
import { QUIZ, answer, digit, goTo, move, moves, number, pick, soloGame, typed } from "./solo-quiz.ts";

/** Round 1 answered: q1 right, q2 wrong (one of two), q3 right, q4 "Lyon" (to mark), q5 "42" (proposed right). */
function roundOne(): GameState {
  let game = soloGame();
  game = answer(game, "q1", pick("b"));
  game = answer(game, "q2", pick("a"));
  game = answer(game, "q3", { type: "trueFalse", value: true });
  game = answer(game, "q4", typed("Lyon"));
  return answer(game, "q5", number("42"));
}

describe("one team (S1)", () => {
  it("a quiz for one team starts as a solo game; solo is the number of teams, never a flag", () => {
    const game = soloGame();
    expect(game.teams).toHaveLength(1);
    expect(isSolo(game)).toBe(true);
    expect(isSolo(soloGame(2))).toBe(false);
    expect(game).not.toHaveProperty("solo");
  });

  it("Play alone on the Teams screen keeps the first team and drops the others with their points, bonus and win", () => {
    const four = goTo(moves(soloGame(4), { type: "setScore", roundId: "r1", teamId: "t3", value: 4 }, { type: "addBonus", teamId: "t2", by: 1 }, { type: "pickWinner", teamId: "t2" }), "teams");
    const alone = move(four, { type: "playAlone" });
    expect(alone.teams.map((team) => team.id)).toEqual(["t1"]);
    expect(alone).toMatchObject({ scores: { r1: {} }, bonus: {}, winner: null });
    expect(move(alone, { type: "playAlone" })).toBe(alone);
    const elsewhere = goTo(soloGame(3), "rules r1");
    expect(move(elsewhere, { type: "playAlone" })).toBe(elsewhere);
  });

  it("one team never shares first place: no tie screen, no tiebreak", () => {
    const game = moves(soloGame(), { type: "setScore", roundId: "r3", teamId: "t1", value: 5 });
    expect(isFirstShared(game)).toBe(false);
    const end = moves(goTo(game, "board r3"), { type: "next" });
    expect(at(end)).toBe("final");
  });
});

describe("soloAnswer (S2)", () => {
  it("is kept on the question's own screen while the time runs or has not started", () => {
    const started = move(goTo(soloGame(), "question q1"), { type: "timerStart" });
    expect(takesAnswer(started, "q1", QUIZ)).toBe(true);
    const picked = move(started, { type: "soloAnswer", questionId: "q1", given: pick("c", "b", "zz") });
    expect(answerOf(picked, "q1")).toEqual(pick("b", "c"));
    expect(answer(soloGame(), "q4", typed("x".repeat(400))).solo?.answers["q4"]).toEqual(typed("x".repeat(300)));
  });

  it("is refused when the time is up, on another screen, for a question not on show, without the quiz and in a game of teams", () => {
    const onQ1 = move(goTo(soloGame(), "question q1"), { type: "timerStart" });
    const given = { type: "soloAnswer", questionId: "q1", given: pick("b") } as const;
    const late = move(onQ1, { type: "tick", ms: 10_000 });
    expect(late.timer.status).toBe("cue");
    expect(takesAnswer(late, "q1", QUIZ)).toBe(false);
    expect(move(late, given)).toBe(late);
    const done = move(late, { type: "timerPause" });
    expect(done.timer.status).toBe("done");
    expect(move(done, given)).toBe(done);
    for (const name of ["question q2", "answer q1", "score r1", "teams"]) {
      const there = goTo(soloGame(), name);
      expect(move(there, given)).toBe(there);
    }
    expect(step(onQ1, given)).toBe(onQ1);
    const teams = goTo(soloGame(2), "question q1");
    expect(move(teams, given)).toBe(teams);
  });

  it("is refused for an answer that does not fit the question (also a typed text for a Golden pyramid's list)", () => {
    const pyramid = goTo(soloGame(), "pyramid r3");
    expect(move(pyramid, { type: "soloAnswer", questionId: "p1", given: typed("Item 0") })).toBe(pyramid);
    const q1 = goTo(soloGame(), "question q1");
    for (const wrong of [typed("b"), { type: "choice", picked: "b" }, { type: "choice", picked: [1] }, { type: "choice" }, 5, "b"]) {
      // @ts-expect-error -- the audience's window may send anything
      expect(move(q1, { type: "soloAnswer", questionId: "q1", given: wrong })).toBe(q1);
    }
    const d1 = goTo(soloGame(), "question d1");
    for (const wrong of [digit(10), digit(1.5), digit(-1)]) expect(move(d1, { type: "soloAnswer", questionId: "d1", given: wrong })).toBe(d1);
    const q3 = goTo(soloGame(), "question q3");
    // @ts-expect-error -- not a boolean
    expect(move(q3, { type: "soloAnswer", questionId: "q3", given: { type: "trueFalse", value: "yes" } })).toBe(q3);
  });

  it("an empty answer clears it; the same answer changes nothing", () => {
    const lyon = answer(soloGame(), "q4", typed("Lyon"));
    expect(move(lyon, { type: "soloAnswer", questionId: "q4", given: typed("Lyon") })).toBe(lyon);
    expect(move(lyon, { type: "soloAnswer", questionId: "q4", given: typed("   ") }).solo?.answers).toEqual({});
    expect(answer(answer(soloGame(), "q1", pick("a")), "q1", pick()).solo).toBeUndefined();
    expect(answer(answer(soloGame(), "q3", { type: "trueFalse", value: false }), "q3", null).solo?.answers).toEqual({});
    const none = goTo(soloGame(), "question q1");
    expect(move(none, { type: "soloAnswer", questionId: "q1", given: null })).toBe(none);
  });
});

describe("the round's points (S3–S5)", () => {
  it("a standard round: counted when its score screen is reached, never before; a mark changes the sum", () => {
    const game = roundOne();
    // Nothing is written while the round is played: the points would tell whether an answer is right.
    expect(game.scores["r1"]).toBeUndefined();
    expect(goTo(game, "answer q5").scores["r1"]).toBeUndefined();
    // q1 1 + q3 1 + q5 2 (42 = 42, proposed right); q2 half right is wrong; q4 waits for a mark.
    expect(roundScore(goTo(game, "score r1"), "r1", "t1")).toBe(4);
    const marked = move(goTo(game, "score r1"), { type: "soloMark", questionId: "q4", right: true });
    expect(roundScore(marked, "r1", "t1")).toBe(5);
    expect(roundScore(move(marked, { type: "soloMark", questionId: "q5", right: false }), "r1", "t1")).toBe(3);
  });

  it("a Safe: one point a digit and its bonus when all five are right", () => {
    const safe = (...code: number[]): GameState => goTo(code.reduce((game, n, index) => answer(game, `d${String(index + 1)}`, digit(n)), soloGame()), "score r2");
    expect(roundScore(safe(1, 2, 3, 4, 5), "r2", "t1")).toBe(8);
    expect(roundScore(safe(1, 2, 9, 4, 5), "r2", "t1")).toBe(4);
  });

  it("setScore is refused for every round answered on the slide, answered or not — the Golden pyramid's too (SOLO-SPEC §8, was S9)", () => {
    const game = roundOne();
    expect([isScoredFromMarks(game, "r1", QUIZ), isScoredFromMarks(soloGame(), "r2", QUIZ), isScoredFromMarks(game, "r3", QUIZ)]).toEqual([true, true, true]);
    expect(move(game, { type: "setScore", roundId: "r1", teamId: "t1", value: 9 })).toBe(game);
    expect(move(game, { type: "setScore", roundId: "r2", teamId: "t1", value: 2 })).toBe(game);
    expect(move(game, { type: "setScore", roundId: "r3", teamId: "t1", value: 6 })).toBe(game);
  });

  it("a game that becomes solo in the middle keeps the rounds with points by hand as they are; the others are scored from their marks", () => {
    const two = moves(soloGame(2), { type: "setScore", roundId: "r2", teamId: "t1", value: 3 }, { type: "setScore", roundId: "r1", teamId: "t2", value: 9 });
    const alone = move(two, { type: "removeTeam", teamId: "t2" });
    expect(alone.solo?.byHand).toEqual(["r2"]);
    expect(alone.scores).toEqual({ r1: {}, r2: { t1: 3 } });
    // The round kept by hand: the stepper works, its questions take no answer.
    expect(roundScore(move(alone, { type: "setScore", roundId: "r2", teamId: "t1", value: 2 }), "r2", "t1")).toBe(2);
    const d1 = goTo(alone, "question d1");
    expect(move(d1, { type: "soloAnswer", questionId: "d1", given: digit(1) })).toBe(d1);
    expect(roundScore(goTo(d1, "score r2"), "r2", "t1")).toBe(3);
    // A round with no points by hand is answered from then on and scored from its marks.
    expect(goTo(answer(alone, "q1", pick("b")), "score r1").scores).toEqual({ r1: { t1: 1 }, r2: { t1: 3 } });
  });

  it("a team added makes a normal game: the answers go, the points stay; Start again clears both", () => {
    const game = goTo(roundOne(), "score r1");
    const joined = move(game, { type: "addTeam", name: "Friends" });
    expect(joined).not.toHaveProperty("solo");
    expect(roundScore(joined, "r1", "t1")).toBe(4);
    expect(move(joined, { type: "setScore", roundId: "r1", teamId: "t1", value: 9 }).scores["r1"]).toEqual({ t1: 9 });
    const restarted = move(game, { type: "restart" });
    expect(restarted).not.toHaveProperty("solo");
    expect(restarted.scores).toEqual({});
  });
});

describe("soloMark (S4)", () => {
  it("marks a typed answer on its round's score screen, revealed or not", () => {
    const score = goTo(roundOne(), "score r1");
    expect(markOf(move(score, { type: "soloMark", questionId: "q4", right: false }), "q4")).toBe(false);
    const revealed = move(score, { type: "next" });
    expect(at(revealed)).toBe("score r1 revealed");
    expect(markOf(move(revealed, { type: "soloMark", questionId: "q4", right: true }), "q4")).toBe(true);
  });

  it("is refused elsewhere, for a fixed mark, for an empty typed answer, for the same mark and for anything but a boolean", () => {
    const game = roundOne();
    for (const name of ["answer q4", "board r1", "score r2"]) {
      const there = goTo(game, name);
      expect(move(there, { type: "soloMark", questionId: "q4", right: true })).toBe(there);
    }
    const score = goTo(game, "score r1");
    expect(move(score, { type: "soloMark", questionId: "q1", right: false })).toBe(score);
    const empty = goTo(soloGame(), "score r1");
    expect(move(empty, { type: "soloMark", questionId: "q4", right: true })).toBe(empty);
    const marked = move(score, { type: "soloMark", questionId: "q4", right: true });
    expect(move(marked, { type: "soloMark", questionId: "q4", right: true })).toBe(marked);
    // @ts-expect-error -- the audience's window may send anything
    expect(move(score, { type: "soloMark", questionId: "q4", right: "yes" })).toBe(score);
    expect(move(score, { type: "soloMark", questionId: "nope", right: true })).toBe(score);
    expect(step(score, { type: "soloMark", questionId: "q4", right: true })).toBe(score);
  });
});

describe("next on a solo score screen (S6)", () => {
  it("does not leave it while a typed answer is unmarked: the refused presses are counted, then it goes on", () => {
    const score = move(goTo(roundOne(), "score r1"), { type: "next" });
    expect(unmarkedHere(score, QUIZ)).toEqual(["q4"]);
    const once = move(score, { type: "next" });
    expect(at(once)).toBe("score r1 revealed");
    expect(once.soloNudge).toBe(1);
    const twice = move(once, { type: "next", wide: true });
    expect(twice.soloNudge).toBe(2);
    const marked = move(twice, { type: "soloMark", questionId: "q4", right: false });
    const on = move(marked, { type: "next" });
    expect(at(on)).toBe("board r1");
    expect(on).not.toHaveProperty("soloNudge");
  });

  it("a wide stage is held at once; the upright stage first shows its second part", () => {
    const score = goTo(roundOne(), "score r1");
    expect(at(move(score, { type: "next" }))).toBe("score r1 revealed");
    expect(move(score, { type: "next", wide: true }).soloNudge).toBe(1);
  });

  it("Back and a jump from the menu still leave it; a round with nothing to mark is never held", () => {
    const score = move(goTo(roundOne(), "score r1"), { type: "next" });
    expect(at(move(score, { type: "back" }))).toBe("score r1");
    expect(at(move(move(score, { type: "back" }), { type: "back" }))).toBe("answer q5");
    expect(at(goTo(score, "rules r2"))).toBe("rules r2");
    expect(at(moves(goTo(soloGame(), "score r1"), { type: "next" }, { type: "next" }))).toBe("board r1");
    expect(at(moves(goTo(roundOne(), "score r3"), { type: "next" }, { type: "next" }))).toBe("board r3");
  });

  it("the timer's own move on never leaves it while an answer is unmarked", () => {
    const score = goTo(roundOne(), "score r1");
    // A screen kind with a timer on the score entry: the game's move on comes from the cue.
    const cue = deepFreeze({ ...score, step: 1, timer: { status: "cue" as const, totalMs: 1000, leftMs: 0, cueMs: 100 } });
    const held = move(cue, { type: "tick", ms: 500 });
    expect(held.index).toBe(cue.index);
    expect(held.timer).toEqual({ status: "done", totalMs: 1000, leftMs: 0, cueMs: 0 });
    const free = move({ ...cue, solo: { answers: {}, marks: {} } }, { type: "tick", ms: 500 });
    expect(at(free)).toBe("board r1");
  });

  it("a question's time running out still moves a solo game on by itself", () => {
    const q1 = move(goTo(soloGame(), "question q1"), { type: "timerStart" });
    expect(at(moves(q1, { type: "tick", ms: 10_000 }, { type: "tick", ms: 5000 }))).toBe("question q2");
  });

  it("without the quiz, or with other screen kinds, the reducer plays as before", () => {
    const score = goTo(roundOne(), "score r1");
    expect(at(step(step(score, { type: "next" }), { type: "next" }))).toBe("board r1");
    const kinds = createScreenKinds();
    expect(at(step(step(score, { type: "next" }, kinds, QUIZ), { type: "next" }, kinds, QUIZ))).toBe("score r1 revealed");
  });
});
