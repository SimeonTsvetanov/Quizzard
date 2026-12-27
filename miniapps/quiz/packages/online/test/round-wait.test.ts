// The end of an open round is the host's (docs/online/EARLIER-ANSWERS.md E3): with "Questions follow by themselves" on,
// the game goes on by itself from question to question, but never out of a round whose earlier answers are still open.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { step } from "@simeonts/quizzard-quiz-player";
import { HOST_WORDS, onlineFace } from "../src/host/index.ts";
import { RoundGame, type RoundOptions, pyramid, written } from "./round-game.ts";
import { gameOf, quizFile, quizOf } from "./quiz.ts";
import { LABELS, indexOf } from "./two-questions.ts";

/** How long the game says what comes before its own step (the player's `CUE_MS`). */
const CUE_MS = 2500;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** A game on a round's first screen of questions, its time running as in a round that goes on by itself. */
async function onRound(rounds = [written("a", 2)], options: RoundOptions = {}): Promise<RoundGame> {
  const game = await RoundGame.open(rounds, 1, options);
  while (!game.screen.startsWith("question") && !game.screen.startsWith("pyramid")) game.next();
  return game;
}

/** Time passes on the host's device, with no press. */
function wait(game: RoundGame, ms: number): void {
  game.press({ type: "tick", ms });
  game.settle();
}

/** The words of the bar's main button; `null` = the player's own. */
const button = (game: RoundGame): string | null => onlineFace(game.state, HOST_WORDS.en, { quiz: quizOf(game.file), labels: LABELS })?.text ?? null;

/** The question's time runs out, then the time of the game's own step. */
function runOut(game: RoundGame): void {
  game.timeUp();
  wait(game, CUE_MS + 1);
}

describe("a round that goes on by itself, its answers open", () => {
  it("goes on to the next question by itself, and stays on the last one until the host's Next", async () => {
    const game = await onRound();
    expect(game.state.timer.status).toBe("running");
    game.timeUp();
    expect(game.state.timer.status).toBe("cue");
    wait(game, CUE_MS + 1);
    expect(game.screen).toBe("question aq2");
    game.timeUp();
    // No countdown: the stage would announce an end that does not come.
    expect(game.state.timer).toMatchObject({ status: "done", leftMs: 0, cueMs: 0 });
    wait(game, 60_000);
    expect(game.screen).toBe("question aq2");
    expect(game.online.phase).toBe("open");
    game.phone(0).type("aq1", "caught up");
    game.next();
    expect(game.screen).toBe("answers");
    expect(game.counted(0)).toEqual({ aq1: "caught up" });
  });

  it("stays on the only question of a round", async () => {
    const game = await onRound([written("a", 1)]);
    runOut(game);
    expect(game.screen).toBe("question aq1");
  });

  it("stays when the countdown to the end was already running, as a game saved before did", async () => {
    const game = await onRound([written("a", 1)]);
    game.timeUp();
    game.player.adopt({ ...game.state, timer: { ...game.state.timer, status: "cue", leftMs: 0, cueMs: CUE_MS } });
    wait(game, CUE_MS + 1);
    expect(game.screen).toBe("question aq1");
    expect(game.state.timer).toMatchObject({ status: "done", cueMs: 0 });
  });

  it("does nothing of itself while the last question's time is paused, and stays once it ran out after all", async () => {
    const game = await onRound([written("a", 1)]);
    game.press({ type: "timerToggle" });
    wait(game, 60_000);
    expect(game.state.timer.status).toBe("paused");
    runOut(game);
    expect(game.screen).toBe("question aq1");
  });

  it("does not end the round from a last question that is not asked (points typed by hand), and the button says what the press ends", async () => {
    const game = await onRound([written("a", 2)]);
    game.phone(0).type("aq1", "one");
    // Typed while the move waits for the room's answers: question 2 is then not asked, and question 1's sheet stays open.
    game.press({ type: "next" });
    game.press({ type: "setScore", roundId: "a", teamId: game.teamId(0), value: 3 });
    game.settle();
    expect([game.screen, game.online.open, game.online.sheet?.shut]).toEqual(["question aq2", undefined, undefined]);
    runOut(game);
    expect([game.screen, game.online.sheet?.leaving, button(game)]).toEqual(["question aq2", undefined, HOST_WORDS.en.closeRound]);
    game.next();
    expect([game.screen, game.online.sheet?.shut]).toEqual(["answers", true]);
    expect(game.counted(0)).toEqual({ aq1: "one" });
  });

  it("gives the last question its time again when the host starts the timer once more", async () => {
    const game = await onRound([written("a", 1)]);
    runOut(game);
    game.press({ type: "timerToggle" });
    expect(game.state.timer.status).toBe("running");
    runOut(game);
    expect(game.screen).toBe("question aq1");
  });
});

describe("where the game still ends a round by itself, or never did", () => {
  it("a Golden pyramid ends with its clock", async () => {
    const game = await onRound([pyramid("p")]);
    expect(game.screen).toBe("pyramid");
    runOut(game);
    expect(game.screen).toBe("answers");
  });

  it("a round without earlier answers ends as before", async () => {
    const game = await onRound([written("a", 1)], { earlierAnswers: "off" });
    game.timeUp();
    expect(game.state.timer.status).toBe("cue");
    wait(game, CUE_MS + 1);
    expect(game.screen).toBe("answers");
  });

  it("a round moved on by hand waits on every question", async () => {
    const game = await onRound([{ ...written("a", 2), manualAdvance: true }]);
    runOut(game);
    expect(game.screen).toBe("question aq1");
    game.next();
    runOut(game);
    expect(game.screen).toBe("question aq2");
  });

  it("a game not played online ends the round by itself", () => {
    const start = gameOf(quizFile([written("a", 1)]), 2);
    const on = step(step(start, { type: "jump", index: indexOf(start, "question", "aq1") - 1 }), { type: "next" });
    const up = step(on, { type: "tick", ms: on.timer.leftMs });
    expect(up.timer.status).toBe("cue");
    const after = step(up, { type: "tick", ms: CUE_MS });
    expect(after.screens[after.index]?.screen).toBe("answers");
  });
});

describe("the bar's main button at the end of an open round", () => {
  const { closeQuestion, closeRound } = HOST_WORDS.en;

  it("is Close the round once the last question's time is up, and the player's own again after the press", async () => {
    const game = await onRound();
    expect(button(game)).toBeNull();
    runOut(game);
    expect([game.screen, button(game)]).toEqual(["question aq2", null]);
    runOut(game);
    expect(button(game)).toBe(closeRound);
    game.press({ type: "black" });
    expect(button(game)).toBeNull();
    game.press({ type: "black" });
    expect(button(game)).toBe(closeRound);
    // The press waits for the room's answers: nothing is left to close.
    game.press({ type: "next" });
    expect([game.online.phase, button(game)]).toEqual(["locking", null]);
    game.settle();
    expect(button(game)).toBeNull();
  });

  it("says what the press closes once every team has answered: the question, or on the last one the round, also with time left", async () => {
    const game = await onRound();
    game.phone(0).type("aq1", "one");
    game.settle();
    expect(button(game)).toBe(closeQuestion);
    game.next();
    game.phone(0).type("aq2", "two");
    game.settle();
    expect([game.state.timer.status, button(game)]).toEqual(["running", closeRound]);
  });

  it("is Close the question as before where no earlier answers are open, and on a pyramid", async () => {
    const off = await onRound([written("a", 1)], { earlierAnswers: "off" });
    off.phone(0).type("aq1", "one");
    off.settle();
    expect(button(off)).toBe(closeQuestion);
    const peak = await onRound([pyramid("p")]);
    peak.timeUp();
    expect(button(peak)).not.toBe(closeRound);
  });
});
