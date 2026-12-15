// @vitest-environment jsdom
// Playing alone after the code review of 2026-12-08 (DECISIONS "Playing alone, after the code review"): an answer is
// final once its screen is left for a later one or its time runs out — through Back, a jump from the menu, the timer
// set back and a reload; a round that holds a question not answered on the slide takes no answer and waits for no
// mark; a Safe's code slide shows the code given; a round left behind keeps its points in any language; a typed answer
// with markup is only ever text.
import type { Answer, Given, Question, QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import { createGame } from "../src/game/create.ts";
import { restore, toSaved } from "../src/game/save.ts";
import { roundScore } from "../src/game/scores.ts";
import { type SoloQuiz, answerOf, soloQuiz } from "../src/game/solo.ts";
import { takesAnswer, unmarkedHere } from "../src/game/solo-screen.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { createScoreboard } from "../src/ui/scoreboard.ts";
import { answerView, codeView } from "../src/views/answers.ts";
import { contextOf, type ViewEntry } from "../src/views/context.ts";
import { questionView } from "../src/views/question.ts";
import { scoreView } from "../src/views/score.ts";
import { at, deepFreeze, screenNames } from "./helpers.ts";
import { QUIZ, answer, goTo, move, moves, pick, soloFile, soloGame, typed } from "./solo-quiz.ts";

const given = (questionId: string, value: Given): GameAction => ({ type: "soloAnswer", questionId, given: value });

describe("an answer is final once its screen is left or its time runs out (S2)", () => {
  it("after Back: the question left shows the answer given and takes no other; Back itself makes nothing final", () => {
    const q2 = moves(goTo(soloGame(), "question q1"), given("q1", pick("a")), { type: "next" });
    expect([at(q2), q2.solo?.locked]).toEqual(["question q2", ["q1"]]);
    const back = move(q2, { type: "back" });
    expect(at(back)).toBe("question q1");
    expect(takesAnswer(back, "q1", QUIZ)).toBe(false);
    expect(move(back, given("q1", pick("b")))).toBe(back);
    expect(answerOf(back, "q1")).toEqual(pick("a"));
    expect(takesAnswer(move(back, { type: "next" }), "q2", QUIZ)).toBe(true);
  });

  it("after the answer slides and a jump back from the menu; a question passed by a jump is final with no answer", () => {
    const seen = goTo(answer(soloGame(), "q1", pick("a")), "answer q1");
    const there = goTo(seen, "question q1");
    expect(move(there, given("q1", pick("b")))).toBe(there);
    const skipped = goTo(seen, "question q3");
    expect(move(skipped, { type: "soloAnswer", questionId: "q3", given: { type: "trueFalse", value: true } })).toBe(skipped);
    expect(seen.solo?.locked).toEqual(expect.arrayContaining(["q1", "q2", "q3", "q4", "q5"]));
  });

  it("after the time ran out, with the timer set back and started again", () => {
    const late = moves(goTo(soloGame(), "question q1"), { type: "timerStart" }, given("q1", pick("a")), { type: "tick", ms: 10_000 });
    expect(late.solo?.locked).toEqual(["q1"]);
    const again = moves(late, { type: "timerReset" }, { type: "timerStart" });
    expect(again.timer.status).toBe("running");
    expect(move(again, given("q1", pick("b")))).toBe(again);
  });

  it("through a reload: the list is saved; a time run out but not yet written final is final; a save without the list has none", () => {
    const stored = (state: GameState): Record<string, unknown> => JSON.parse(JSON.stringify(toSaved(state))) as Record<string, unknown>;
    const back = restore(soloGame(), stored(move(answer(soloGame(), "q1", pick("a")), { type: "next" })), QUIZ);
    expect(back.solo?.locked).toEqual(["q1"]);
    const onQ1 = goTo(back, "question q1");
    expect(move(onQ1, given("q1", pick("b")))).toBe(onQ1);
    const open = stored(answer(soloGame(), "q1", pick("a")));
    const ranOut = restore(soloGame(), { ...open, timer: { status: "done", totalMs: 10_000, leftMs: 0, cueMs: 0 } }, QUIZ);
    expect(ranOut.solo?.locked).toEqual(["q1"]);
    expect(takesAnswer(move(ranOut, { type: "timerReset" }), "q1", QUIZ)).toBe(false);
    expect(restore(soloGame(), { ...open, solo: { answers: { q1: pick("a") }, marks: {} } }, QUIZ).solo?.locked).toBeUndefined();
  });
});

/** A small quiz of its own: a round with a list question beside an open one, a Safe shown as one code, a number worth 1. */
const q = (id: string, value: Answer): Question => ({ id, kind: "text", prompt: `${id}?`, answer: value });
const r = (id: string, kind: string, questions: readonly Question[], extra: Partial<Round> = {}): Round => ({ id, kind, name: id, defaults: { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions, ...extra });
const OTHER: QuizFile = {
  ...soloFile(),
  quiz: {
    ...soloFile().quiz,
    id: "other",
    rounds: [
      r("m1", "standard", [q("o1", { type: "open", text: "Paris" }), q("l1", { type: "list", items: ["Ohio"] })]),
      r("s1", "safe", [1, 2, 3, 4, 5].map((digit) => q(`c${String(digit)}`, { type: "digit", digit })), { data: { bonus: 3 }, answersTogether: true }),
      r("n1", "standard", [q("h1", { type: "number", value: 3.5 })]),
    ],
  },
};
const otherGame = (): GameState => deepFreeze(createGame(OTHER, { teamName: (n) => `Team ${String(n)}` }));
const play = (state: GameState, quiz: SoloQuiz, ...actions: GameAction[]): GameState => actions.reduce((game, action) => deepFreeze(step(game, action, undefined, quiz)), state);
const jump = (state: GameState, name: string): GameAction => ({ type: "jump", index: screenNames(state).indexOf(name) });

/** A view of the other quiz drawn in the host's window. */
function drawOther(view: ViewEntry, state: GameState): HTMLElement {
  const env = createEnv({ file: OTHER, dispatch: () => undefined });
  const drawn = view.stage(contextOf(env, state, { canEdit: true, clock: null }));
  document.body.replaceChildren(drawn.element);
  return drawn.element;
}

describe("a round with a question not answered on the slide (S9; one condition everywhere)", () => {
  const EN = soloQuiz(OTHER.quiz, "en");

  it("takes no answer: no field on its open question, the move refused", () => {
    const o1 = play(otherGame(), EN, jump(otherGame(), "question o1"));
    expect(drawOther(questionView, o1).querySelector("input, button.qp-solo-option")).toBeNull();
    expect(play(o1, EN, { type: "soloAnswer", questionId: "o1", given: typed("Lyon") })).toBe(o1);
  });

  it("an answer kept from elsewhere (a save) waits for no mark: the stepper, and \"next\" goes on", () => {
    const saved = { ...JSON.parse(JSON.stringify(toSaved(otherGame()))) as Record<string, unknown>, solo: { answers: { o1: typed("Lyon") }, marks: {} } };
    const score = play(restore(otherGame(), saved, EN), EN, jump(otherGame(), "score m1"));
    expect(answerOf(score, "o1")).toEqual(typed("Lyon"));
    expect(unmarkedHere(score, EN)).toEqual([]);
    expect(drawOther(scoreView, score).querySelector(".qp-stepper")).not.toBeNull();
    expect(at(play(score, EN, { type: "next", wide: true }))).toBe("board m1");
  });
});

describe("a Safe whose answers are shown together (S8)", () => {
  it("its code slide shows the code given under the right one; nothing given is \"No answer\"", () => {
    const EN = soloQuiz(OTHER.quiz, "en");
    let game = otherGame();
    for (const [n, digit] of [1, 2, 9, 4].entries()) game = play(game, EN, jump(game, `question c${String(n + 1)}`), { type: "soloAnswer", questionId: `c${String(n + 1)}`, given: { type: "digit", digit } });
    expect(drawOther(codeView, play(game, EN, jump(game, "code c5"))).querySelector(".qp-solo-given")?.textContent).toBe("Your answer: 1 2 9 4 ?");
    expect(drawOther(codeView, play(otherGame(), EN, jump(otherGame(), "code c5"))).querySelector(".qp-solo-given")?.textContent).toBe("No answer");
  });
});

describe("a round left behind (finding 11: the language never changes past rounds)", () => {
  it("turns the proposal into a mark when its score screen is left: \"3,5\" proposed right in Bulgarian stays right in English", () => {
    const BG = soloQuiz(OTHER.quiz, "bg");
    const answered = play(otherGame(), BG, jump(otherGame(), "question h1"), { type: "soloAnswer", questionId: "h1", given: { type: "number", text: "3,5" } }, jump(otherGame(), "score n1"));
    expect(roundScore(answered, "n1", "t1")).toBe(1);
    const left = play(answered, BG, { type: "next", wide: true });
    expect(left.solo?.marks).toEqual({ h1: true });
    const english = restore(otherGame(), JSON.parse(JSON.stringify(toSaved(left))), soloQuiz(OTHER.quiz, "en"));
    expect(roundScore(english, "n1", "t1")).toBe(1);
  });
});

describe("a typed answer with markup is only ever text", () => {
  const MARKUP = '<img src=x onerror="globalThis.hacked=1">';
  const env = createEnv({ file: soloFile(), dispatch: () => undefined });
  const typedIn = (): GameState => answer(answer(soloGame(), "q1", pick("b")), "q4", typed(MARKUP));
  const drawn = (view: ViewEntry, state: GameState): HTMLElement => view.stage(contextOf(env, state, { canEdit: true, clock: null })).element;

  it("on the answer slide, the score list and in the Scores dialog", () => {
    const slide = drawn(answerView, goTo(typedIn(), "answer q4"));
    const list = drawn(scoreView, goTo(typedIn(), "score r1"));
    const board = createScoreboard(env, goTo(typedIn(), "score r1")).element;
    for (const root of [slide, list, board]) expect(root.querySelector("img")).toBeNull();
    expect(slide.querySelector(".qp-solo-given")?.textContent).toBe(`Your answer: ${MARKUP}`);
    expect(list.querySelector('[data-solo-row="q4"] .qp-solo-text')?.textContent).toBe(MARKUP);
    expect("hacked" in globalThis).toBe(false);
  });
});
