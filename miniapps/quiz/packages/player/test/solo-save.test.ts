// A solo game saved and continued (SOLO-SPEC S11): the answers and marks are an optional part of the saved game,
// fitted to the quiz as it is now; a saved game with one team is no longer thrown away.
import { describe, expect, it } from "vitest";
import { roundScore } from "../src/game/scores.ts";
import { restingTimer, restore, toSaved } from "../src/game/save.ts";
import { soloQuiz } from "../src/game/solo.ts";
import type { GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { QUIZ, STANDARD, answer, goTo, move, number, pick, soloFile, soloGame, typed } from "./solo-quiz.ts";

/** What storage gives back: the saved value through JSON. */
const stored = (state: GameState): Record<string, unknown> => JSON.parse(JSON.stringify(toSaved(state))) as Record<string, unknown>;

function played(): GameState {
  const game = answer(answer(answer(soloGame(), "q1", pick("b")), "q4", typed("Lyon")), "q5", number("42"));
  return move(move(move(goTo(game, "score r1"), { type: "soloMark", questionId: "q4", right: true }), { type: "next" }), { type: "next", wide: true });
}

describe("the saved solo game", () => {
  it("comes back with its answers, marks and points — but not the count of refused presses", () => {
    const game = played();
    // With the screen it is on, found again after an edit of the quiz (third review, 2026-12-08).
    expect(toSaved(game).solo).toEqual({ ...game.solo, at: { screen: "board", roundId: "r1" } });
    expect(toSaved(game)).not.toHaveProperty("soloNudge");
    expect(restore(soloGame(), stored(game), QUIZ)).toEqual(game);
  });

  it("a saved game with one team is continued; one without answers reads as none", () => {
    // SOLO-SPEC §8 (was S9): the pyramid alone takes no typed points; a game that became solo with them keeps it by hand.
    const one = move(move(soloGame(2), { type: "setScore", roundId: "r3", teamId: "t1", value: 4 }), { type: "removeTeam", teamId: "t2" });
    expect(one.solo).toEqual({ answers: {}, marks: {}, byHand: ["r3"] });
    const back = restore(soloGame(), { ...stored(one), solo: undefined }, QUIZ);
    expect(back.teams).toHaveLength(1);
    expect(roundScore(back, "r3", "t1")).toBe(4);
    // No answer is read; the points can only have been typed, and are kept by hand (second code review, 2026-12-08).
    expect(back.solo).toEqual({ answers: {}, marks: {}, byHand: ["r3"] });
  });

  it("drops what no longer fits the quiz: unknown questions, answers of another shape, marks that are no booleans", () => {
    const saved = { ...stored(played()), solo: { at: { screen: "board", roundId: "r1" }, answers: { q1: { type: "open", text: "b" }, q3: { type: "trueFalse", value: true }, gone: pick("b"), p1: typed("Item 0"), tb1: number("10"), q2: { type: "choice", picked: ["zz"] } }, marks: { q4: "yes", q5: false, gone: true } } };
    const back = restore(soloGame(), saved, QUIZ);
    // Every question before the screen the save names is final, and the round whose score screen was left is closed.
    expect(back.solo).toEqual({ answers: { q3: { type: "trueFalse", value: true } }, marks: { q5: false }, locked: ["q1", "q2", "q3", "q4", "q5"], closed: ["r1"] });
    // q3 right (1); q5 has no answer: wrong whatever the mark.
    expect(roundScore(back, "r1", "t1")).toBe(1);
  });

  it("writes the points again from the marks on the score screen; a closed round keeps the points it was given", () => {
    const file = soloFile();
    const repriced = soloQuiz({ rounds: file.quiz.rounds.map((round) => (round.id === STANDARD.id ? { ...round, questions: round.questions.map((question) => ({ ...question, points: { value: 3 } })) } : round)) }, "en");
    const onScore = { ...stored(move(goTo(answer(answer(answer(soloGame(), "q1", pick("b")), "q4", typed("Lyon")), "q5", number("42")), "score r1"), { type: "soloMark", questionId: "q4", right: true })), scores: { r1: { t1: 99 } } };
    expect(roundScore(restore(soloGame(), onScore, QUIZ), "r1", "t1")).toBe(4);
    expect(roundScore(restore(soloGame(), onScore, repriced), "r1", "t1")).toBe(9);
    // Third review, 2026-12-08: a round left behind is fixed — an edit of the quiz never moves its points.
    const closed = { ...stored(played()), scores: { r1: { t1: 99 } } };
    expect(roundScore(restore(soloGame(), closed, QUIZ), "r1", "t1")).toBe(99);
    expect(roundScore(restore(soloGame(), stored(played()), repriced), "r1", "t1")).toBe(4);
  });

  it("a game played without the quiz keeps no solo part, so its save comes back the same (game.property seed -740569356)", () => {
    const alone = step(step(soloGame(2), { type: "removeTeam", teamId: "t1" }), { type: "setScore", roundId: "r1", teamId: "t2", value: 1 });
    expect(alone).not.toHaveProperty("solo");
    expect(restore(soloGame(2), stored(alone))).toEqual({ ...alone, timer: restingTimer(alone.timer) });
  });

  it("drops the answers of a game of teams and when the quiz is not given", () => {
    const solo = stored(played());
    const teams = { ...solo, teams: [...(solo["teams"] as unknown[]), { id: "t2", name: "Friends" }] };
    expect(restore(soloGame(2), teams, QUIZ)).not.toHaveProperty("solo");
    expect(restore(soloGame(), solo)).not.toHaveProperty("solo");
    // No answer is read: the round's points can only have been typed, and are kept by hand.
    expect(restore(soloGame(), { ...solo, solo: "x" }, QUIZ).solo).toEqual({ answers: {}, marks: {}, byHand: ["r1"] });
  });
});
