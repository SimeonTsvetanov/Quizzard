// @vitest-environment jsdom
// Playing alone after the second code review of 2026-12-08 (DECISIONS "Playing alone, after the second review"): the
// host panel keeps the right answer of a question answered on the slide; a round's marks are final once its score
// screen is left; points typed in a solo game are kept by hand, also when the quiz is edited or the save missed them;
// every question before a restored screen, and every one "Play from here" passes, is final; points a build wrote at a
// tap are dropped until their round's score screen.
import type { Answer, Question, QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEnv } from "../src/env.ts";
import { createGame, startAt } from "../src/game/create.ts";
import { restore, toSaved } from "../src/game/save.ts";
import { roundScore } from "../src/game/scores.ts";
import { type SoloQuiz, soloQuiz } from "../src/game/solo.ts";
import { takesAnswer } from "../src/game/solo-screen.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import type { Commands } from "../src/ui/commands.ts";
import { createPanel } from "../src/ui/panel.ts";
import { contextOf } from "../src/views/context.ts";
import { scoreView } from "../src/views/score.ts";
import { at, deepFreeze, screenNames } from "./helpers.ts";
import { QUIZ, answer, goTo, move, pick, soloFile, soloGame, typed } from "./solo-quiz.ts";

/** What storage gives back: the saved value through JSON. */
const stored = (state: GameState): Record<string, unknown> => JSON.parse(JSON.stringify(toSaved(state))) as Record<string, unknown>;
const q = (id: string, value: Answer): Question => ({ id, kind: "text", prompt: `${id}?`, answer: value });
const r = (id: string, questions: readonly Question[]): Round => ({ id, kind: "standard", name: id, defaults: { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions });
const fileOf = (rounds: readonly Round[]): QuizFile => ({ ...soloFile(), quiz: { ...soloFile().quiz, id: "edited", rounds } });
const gameOf = (file: QuizFile): GameState => deepFreeze(createGame(file, { teamName: (n) => `Team ${String(n)}` }));
const play = (state: GameState, quiz: SoloQuiz, ...actions: GameAction[]): GameState => actions.reduce((game, action) => deepFreeze(step(game, action, undefined, quiz)), state);
const jump = (state: GameState, name: string): GameAction => ({ type: "jump", index: screenNames(state).indexOf(name) });

// jsdom has no ResizeObserver and no font list; nothing here depends on a size or a font.
class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
  if (!("fonts" in document)) Object.defineProperty(document, "fonts", { value: new EventTarget(), configurable: true });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("the host panel's answer card on a question (finding 1; §6 Q2)", () => {
  const commands: Commands = { dispatch: () => undefined, openMenu: () => undefined, openScores: () => undefined, toggleFullscreen: () => undefined, toggleAudience: () => undefined, exit: null };
  /** The answer card of the host panel showing a game of a quiz. */
  const card = (file: QuizFile, state: GameState): HTMLElement => {
    const panel = createPanel(createEnv({ file, dispatch: () => undefined }), commands);
    document.body.replaceChildren(panel.element);
    panel.update(state);
    const found = panel.element.querySelector<HTMLElement>('[data-card="answer"]');
    if (!found) throw new Error("No answer card");
    return found;
  };

  it("played alone, a question answered on the slide shows no right answer, not even to a screen reader", () => {
    for (const id of ["q1", "q4"]) {
      const shown = card(soloFile(), goTo(soloGame(), `question ${id}`));
      expect(shown.querySelector("[data-host-answer], .qp-host-explanation, .qp-host-note, .qp-host-points")).toBeNull();
      expect(shown.textContent).toBe("AnswerPlaying alone: the right answer shows after the round's questions.");
    }
  });

  it("a game of teams and a round scored by hand keep the answer; the answer slides show it alone too", () => {
    expect(card(soloFile(2), goTo(soloGame(2), "question q4")).querySelector("[data-host-answer]")?.textContent).toBe("Paris");
    expect(card(soloFile(), goTo(soloGame(), "answer q4")).querySelector("[data-host-answer]")?.textContent).toBe("Paris");
    const byHand = fileOf([r("m1", [q("o1", { type: "open", text: "Paris" }), q("l1", { type: "list", items: ["Ohio"] })])]);
    const game = gameOf(byHand);
    const shown = card(byHand, play(game, soloQuiz(byHand.quiz, "en"), jump(game, "question o1")));
    expect(shown.querySelector("[data-host-answer]")?.textContent).toBe("Paris");
  });
});

describe("a round's marks are final once its score screen is left (finding 2; §7)", () => {
  const marked = (): GameState => move(goTo(answer(soloGame(), "q4", typed("Lyon")), "score r1"), { type: "soloMark", questionId: "q4", right: false });

  it("Back or a jump to it refuses ✓ / ✗; before it is left, a mark still changes", () => {
    expect(move(marked(), { type: "soloMark", questionId: "q4", right: true }).solo?.marks).toEqual({ q4: true });
    const left = move(marked(), { type: "next", wide: true });
    expect([at(left), left.solo?.closed]).toEqual(["board r1", ["r1"]]);
    for (const again of [move(left, { type: "back", wide: true }), goTo(left, "score r1")]) {
      expect(at(again)).toMatch(/^score r1/);
      expect(move(again, { type: "soloMark", questionId: "q4", right: true })).toBe(again);
      expect(roundScore(again, "r1", "t1")).toBe(0);
    }
  });

  it("its rows are drawn with fixed marks, no buttons; the list stays the same through a reload", () => {
    const back = goTo(restore(soloGame(), stored(move(marked(), { type: "next", wide: true })), QUIZ), "score r1");
    expect(back.solo?.closed).toEqual(["r1"]);
    const env = createEnv({ file: soloFile(), dispatch: () => undefined });
    const drawn = scoreView.stage(contextOf(env, back, { canEdit: true, clock: null })).element;
    expect(drawn.querySelector("[data-solo-mark]")).toBeNull();
    expect(drawn.querySelector('[data-solo-row="q4"]')?.getAttribute("data-mark")).toBe("wrong");
    expect(drawn.querySelector('[data-solo-row="q4"] .qp-solo-mark svg')).not.toBeNull();
  });
});

describe("points typed in a solo game are kept by hand (finding 3)", () => {
  // m1 holds a list question, so its points are typed; the quiz is then edited to drop it.
  const before = fileOf([r("m1", [q("o1", { type: "open", text: "Paris" }), q("l1", { type: "list", items: ["Ohio"] })]), r("n1", [q("h1", { type: "open", text: "x" })])]);
  const after = fileOf([r("m1", [q("o1", { type: "open", text: "Paris" })]), r("n1", [q("h1", { type: "open", text: "x" })])]);

  it("a round whose points were typed keeps them after the quiz is edited and the game reloaded", () => {
    const quiz = soloQuiz(before.quiz, "en");
    const scored = play(gameOf(before), quiz, jump(gameOf(before), "score m1"), { type: "setScore", roundId: "m1", teamId: "t1", value: 4 });
    expect(scored.solo?.byHand).toEqual(["m1"]);
    const played = play(scored, quiz, jump(scored, "question h1"));
    const edited = soloQuiz(after.quiz, "en");
    const back = restore(gameOf(after), stored(played), edited);
    expect(roundScore(back, "m1", "t1")).toBe(4);
    expect(roundScore(play(back, edited, { type: "next" }), "m1", "t1")).toBe(4);
  });

  it("a save with `solo` but no `byHand`, or no `solo` at all, keeps points no answer gave", () => {
    const solo = move(move(goTo(goTo(move(goTo(soloGame(2), "score r1"), { type: "setScore", roundId: "r1", teamId: "t1", value: 5 }), "board r1"), "teams"), { type: "playAlone" }), { type: "next" });
    for (const saved of [{ ...stored(solo), solo: { answers: {}, marks: {} } }, { ...stored(solo), solo: undefined }]) {
      const back = restore(soloGame(), JSON.parse(JSON.stringify(saved)), QUIZ);
      expect(back.solo?.byHand).toEqual(["r1"]);
      expect(roundScore(goTo(back, "question d1"), "r1", "t1")).toBe(5);
    }
  });
});

describe("questions before a restored screen are final (finding 4)", () => {
  it("in a save without `locked`, or with no `solo` key and a run-out timer", () => {
    const seen = stored(goTo(answer(soloGame(), "q1", pick("a")), "answer q1"));
    const back = restore(soloGame(), { ...seen, solo: { answers: { q1: pick("a") }, marks: {}, at: { screen: "answer", roundId: "r1", questionId: "q1" } } }, QUIZ);
    expect(takesAnswer(goTo(back, "question q1"), "q1", QUIZ)).toBe(false);
    const ranOut = { ...stored(goTo(soloGame(), "question q2")), solo: undefined, timer: { status: "done", totalMs: 10_000, leftMs: 0, cueMs: 0 } };
    // A save that names no screen does not make final what lies before its number (third review, 2026-12-08).
    expect(restore(soloGame(), JSON.parse(JSON.stringify(ranOut)), QUIZ).solo?.locked).toEqual(["q2"]);
  });

  it("a question added to a round already played cannot change its points", () => {
    const file = soloFile();
    const edited: QuizFile = { ...file, quiz: { ...file.quiz, rounds: file.quiz.rounds.map((one) => (one.id === "r1" ? { ...one, questions: [...one.questions, q("q9", { type: "trueFalse", correct: true })] } : one)) } };
    const quiz = soloQuiz(edited.quiz, "en");
    const back = restore(gameOf(edited), stored(goTo(answer(soloGame(), "q1", pick("b")), "board r1")), quiz);
    const q9 = play(back, quiz, jump(back, "question q9"));
    expect(takesAnswer(q9, "q9", quiz)).toBe(false);
    const done = play(q9, quiz, { type: "soloAnswer", questionId: "q9", given: { type: "trueFalse", value: true } }, jump(q9, "board r1"));
    expect(roundScore(done, "r1", "t1")).toBe(1);
  });

  it("\"Play from here\" makes the questions it passes final", () => {
    const started = startAt(soloGame(), "q3", QUIZ);
    expect(at(started)).toBe("question q3");
    expect(started.solo?.locked).toEqual(["q1", "q2"]);
  });
});

describe("points written at a tap by an earlier build (finding 5)", () => {
  it("are dropped until the round's score screen; a round reached and gone back to keeps its points", () => {
    const tapped = { ...stored(answer(soloGame(), "q1", pick("b"))), scores: { r1: { t1: 1 } } };
    const back = restore(soloGame(), tapped, QUIZ);
    expect(back.scores["r1"]?.["t1"]).toBeUndefined();
    expect(roundScore(goTo(back, "score r1"), "r1", "t1")).toBe(1);
    const reached = move(goTo(answer(soloGame(), "q1", pick("b")), "score r1"), { type: "back" });
    expect(restore(soloGame(), stored(reached), QUIZ).scores).toEqual(reached.scores);
  });
});
