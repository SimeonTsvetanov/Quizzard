// Marking on a round's score screen (code review of the host side, finding 3): a round that shows its answers together
// has no reveal slides, and a jump from a question goes straight past them — so the score screen with written answers
// still to mark shows the marking of the first such question, then the next, before the points table; Next waits until
// none is left; the phones are told as on a reveal. A perfect match is right from the start (Moni 2026-12-17): a question
// whose written answers are all perfect matches has nothing to mark and is passed over.
import type { Given, QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import type { GameState } from "@simeonts/quizzard-quiz-player";
import { describe, expect, it } from "vitest";
import { gameMarking, isRevealHeld, markingKey, onlineFace, hostWords, onlineOf, resultsOf, revealedQuestion } from "../src/host/index.ts";
import { quizFile } from "./quiz.ts";
import { LABELS, goTo } from "./two-questions.ts";
import { started, tableOf } from "./walk.ts";

const DEFAULTS = { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" };
/** r1 (answers together): q1 open "Paris", q2 open "Rome", q3 true/false true; r2: s1 open "Oslo", its reveal slide. */
const ROUNDS: readonly Round[] = [
  { id: "r1", kind: "standard", name: "Together", answersTogether: true, defaults: DEFAULTS, questions: [
    { id: "q1", kind: "text", prompt: "?", answer: { type: "open", text: "Paris" } },
    { id: "q2", kind: "text", prompt: "?", answer: { type: "open", text: "Rome" } },
    { id: "q3", kind: "text", prompt: "?", answer: { type: "trueFalse", correct: true } },
  ] },
  { id: "r2", kind: "standard", name: "One by one", defaults: DEFAULTS, questions: [{ id: "s1", kind: "text", prompt: "?", answer: { type: "open", text: "Oslo" } }] },
];
const FILE: QuizFile = quizFile(ROUNDS);
const table = tableOf(FILE);
const RULES = { quiz: table.quiz, labels: LABELS };

/** The screen on show's kind and round. */
const onShow = (state: GameState): string => `${state.screens[state.index]?.screen ?? ""}:${state.screens[state.index]?.roundId ?? ""}`;

/**
 * Owls (seat 1) and Cats (seat 2) play r1's questions as the room asks them, then Next to its score screen; Cats give
 * `q2Cats` for q2, or nothing.
 */
function atTogetherScore(q2Cats?: string): GameState {
  let game = started(table, FILE, ["Owls", "Cats"]);
  const rome: Readonly<Record<number, Given>> = q2Cats === undefined ? { 1: { type: "open", text: "Rome" } } : { 1: { type: "open", text: "Rome" }, 2: { type: "open", text: q2Cats } };
  const answers: readonly { readonly q: string; readonly by: Readonly<Record<number, Given>> }[] = [
    { q: "q1", by: { 1: { type: "open", text: "Paris" }, 2: { type: "open", text: "Lyon" } } },
    { q: "q2", by: rome },
    { q: "q3", by: { 1: { type: "trueFalse", value: true }, 2: { type: "trueFalse", value: false } } },
  ];
  for (const { q, by } of answers) {
    game = goTo(table, game, "question", q);
    game = table.apply(table.move(game, { type: "next" }), { type: "frozen", q, by });
  }
  // The held Next of q3 ran with its answers: on to the "Answers" stop, the round's only one.
  expect(onShow(game)).toBe("answers:r1");
  game = table.move(game, { type: "next" });
  expect(onShow(game)).toBe("score:r1");
  return game;
}

/** Next until the screen changes (the score screen's points are a step of their own on an upright screen). */
function nextScreen(state: GameState): GameState {
  let game = state;
  for (let presses = 0; presses < 3 && game.index === state.index; presses += 1) game = table.move(game, { type: "next" });
  return game;
}

/** A team's id by its name. */
function teamId(state: GameState, name: string): string {
  return state.teams.find((team) => team.name === name)?.id ?? "";
}

describe("a round with its answers together: marking on its score screen", () => {
  it("marks q1, then q2, then shows the points table; Next waits meanwhile; the phones hear wait — a perfect match right at once —, then their marks", () => {
    // Cats write "Roma" for q2: no perfect match, so q2 has an answer to mark too.
    let game = atTogetherScore("Roma");
    const [owls, cats] = [teamId(game, "Owls"), teamId(game, "Cats")];
    expect(revealedQuestion(game, { quiz: table.quiz })).toBe("q1");
    // Without the quiz only an answer slide is read (a view's structure before it was drawn).
    expect(revealedQuestion(game, {})).toBeUndefined();
    expect(markingKey(game, table.quiz)).toBe("online-mark:q1");
    const model = gameMarking(game, RULES, "");
    expect(model?.questionId).toBe("q1");
    expect(model?.rows.map((row) => [row.text, row.state, row.isMatch])).toEqual([["Paris", "right", true], ["Lyon", "open", false]]);
    expect(model?.steps).toEqual([{ n: 1, state: "current" }, { n: 2, state: "todo" }, { n: 3, state: "done" }]);
    expect(onlineFace(game, hostWords("en"), RULES)).toMatchObject({ off: true });
    expect(isRevealHeld(game, table)).toBe(true);
    expect(nextScreen(game).index).toBe(game.index);
    expect(resultsOf(game, RULES).get("q1")).toMatchObject({ 1: { mark: "right", points: 1 }, 2: { mark: "wait", points: null } });

    game = table.apply(game, { type: "mark", q: "q1", teams: [owls], right: true });
    // Owls' "Paris" was right already: "Lyon" is what the screen waits for.
    expect(revealedQuestion(game, { quiz: table.quiz })).toBe("q1");
    game = table.apply(game, { type: "mark", q: "q1", teams: [cats], right: false });
    expect(resultsOf(game, RULES).get("q1")).toMatchObject({ 1: { mark: "right", points: 1 }, 2: { mark: "wrong", points: 0 } });
    expect(revealedQuestion(game, { quiz: table.quiz })).toBe("q2");
    expect(gameMarking(game, RULES, "")?.steps).toEqual([{ n: 1, state: "done" }, { n: 2, state: "current" }, { n: 3, state: "done" }]);
    expect(nextScreen(game).index).toBe(game.index);
    expect(resultsOf(game, RULES).get("q2")).toMatchObject({ 1: { mark: "right", points: 1 }, 2: { mark: "wait", points: null } });

    game = table.apply(game, { type: "mark", q: "q2", teams: [cats], right: false });
    expect(revealedQuestion(game, { quiz: table.quiz })).toBeUndefined();
    expect([gameMarking(game, RULES, ""), markingKey(game, table.quiz)]).toEqual([null, null]);
    expect(game.scores["r1"]).toEqual({ [owls]: 3, [cats]: 0 });
    expect(onShow(nextScreen(game))).toBe("board:r1");
  });

  it("passes over a question whose written answers are all perfect matches: after q1 the points table, with the match's points", () => {
    let game = atTogetherScore();
    const [owls, cats] = [teamId(game, "Owls"), teamId(game, "Cats")];
    expect(revealedQuestion(game, { quiz: table.quiz })).toBe("q1");
    // q2: Owls' "Rome" is a perfect match and Cats gave nothing, so its step is done before any tap.
    expect(gameMarking(game, RULES, "")?.steps).toEqual([{ n: 1, state: "current" }, { n: 2, state: "done" }, { n: 3, state: "done" }]);
    expect(resultsOf(game, RULES).get("q2")).toMatchObject({ 1: { mark: "right", points: 1 }, 2: { mark: "wrong", points: 0 } });
    expect(isRevealHeld(game, table)).toBe(true);
    game = table.apply(game, { type: "mark", q: "q1", teams: [cats], right: false });
    expect(revealedQuestion(game, { quiz: table.quiz })).toBeUndefined();
    expect([gameMarking(game, RULES, ""), markingKey(game, table.quiz)]).toEqual([null, null]);
    expect(isRevealHeld(game, table)).toBe(false);
    expect(game.scores["r1"]).toEqual({ [owls]: 3, [cats]: 0 });
    expect(onShow(nextScreen(game))).toBe("board:r1");
  });
});

describe("a jump from a question straight to its round's score screen", () => {
  /** Owls and Cats on s1, a jump to r2's score screen, then the room's answers: Cats' `text`, Owls nothing. */
  function jumped(text: string): GameState {
    let game = goTo(table, started(table, FILE, ["Owls", "Cats"]), "question", "s1");
    expect(onlineOf(game)?.phase).toBe("open");
    game = goTo(table, game, "score", "r2");
    expect(onlineOf(game)?.phase).toBe("locking");
    game = table.apply(game, { type: "frozen", q: "s1", by: { 2: { type: "open", text } } });
    expect(onShow(game)).toBe("score:r2");
    return game;
  }

  it("waits for the room's answers, then marks there what the reveal slides were skipped for", () => {
    let game = jumped("Bergen");
    expect(revealedQuestion(game, { quiz: table.quiz })).toBe("s1");
    // A row per team, in the teams' order: Owls gave nothing, Cats' "Bergen" waits.
    expect(gameMarking(game, RULES, "")?.rows.map((row) => [row.text, row.state])).toEqual([["", "wrong"], ["Bergen", "open"]]);
    expect(nextScreen(game).index).toBe(game.index);
    game = table.apply(game, { type: "mark", q: "s1", teams: [teamId(game, "Cats")], right: true });
    expect(gameMarking(game, RULES, "")).toBeNull();
    expect(game.scores["r2"]).toEqual({ [teamId(game, "Owls")]: 0, [teamId(game, "Cats")]: 1 });
    expect(onShow(nextScreen(game))).toBe("board:r2");
  });

  it("has nothing to mark there when the one written answer is a perfect match: the points table at once, the match counted", () => {
    const game = jumped("Oslo");
    expect(revealedQuestion(game, { quiz: table.quiz })).toBeUndefined();
    expect([gameMarking(game, RULES, ""), isRevealHeld(game, table)]).toEqual([null, false]);
    expect(resultsOf(game, RULES).get("s1")).toMatchObject({ 1: { mark: "wrong", points: 0 }, 2: { mark: "right", points: 1 } });
    expect(game.scores["r2"]).toEqual({ [teamId(game, "Owls")]: 0, [teamId(game, "Cats")]: 1 });
    expect(onShow(nextScreen(game))).toBe("board:r2");
  });
});
