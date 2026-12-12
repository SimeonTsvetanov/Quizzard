// @vitest-environment jsdom
// One team everywhere (SOLO-PLAN SO-05; SOLO-SPEC S9, S10, S12): the final's "X of Y points" — Y every round's most
// as its kind defines it — and one podium place; a board with nothing to move between; the laugh round's words for a
// team with no rivals; the score screen's bubble only in the window with the controls; the question answered in the
// host's panel; a lone hero that cheers where the others would clap. A game of two or more teams draws as before.
import type { QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import { createGame } from "../src/game/create.ts";
import { gameMaxPoints } from "../src/game/solo.ts";
import type { GameState } from "../src/game/state.ts";
import type { ViewEntry } from "../src/views/context.ts";
import { plan } from "../src/heroes/director/planner.ts";
import { boardView } from "../src/views/board.ts";
import { contextOf } from "../src/views/context.ts";
import { finalView } from "../src/views/final.ts";
import { questionView } from "../src/views/question.ts";
import { rulesView } from "../src/views/rules.ts";
import { scoreView, tallyView } from "../src/views/score.ts";
import { QUIZ, answer, goTo, move, number, pick, soloFile, soloGame, typed } from "./solo-quiz.ts";

/** A view of `state` drawn in the host's window (`canEdit`) or the audience's, on the stage or in the host's panel. */
function draw(
  view: ViewEntry,
  state: GameState,
  { file = soloFile(state.teams.length), canEdit = true, lang = "en", panel = false } = {},
): HTMLElement | null {
  const env = createEnv({
    file: { ...file, quiz: { ...file.quiz, language: lang } },
    dispatch: () => undefined,
  });
  const context = contextOf(env, state, { canEdit, clock: null });
  const drawn = panel ? view.panel?.(context) : view.stage(context);
  if (!drawn) return null;
  document.body.replaceChildren(drawn.element);
  return drawn.element;
}

/** Drawn, or the test fails. */
function shown(...args: Parameters<typeof draw>): HTMLElement {
  const root = draw(...args);
  if (!root) throw new Error("no view");
  return root;
}

const texts = (root: ParentNode, selector: string): (string | null)[] =>
  [...root.querySelectorAll(selector)].map((element) => element.textContent);

/**
 * The game's rounds as soloFile() has them: r1 six points (q5 worth 2), the Safe five digits and a bonus of 3, the
 * pyramid 1 + 2 + 3 + 4 accepted answers — its questions have no points of their own, which made it 4 before E-14.
 */
const MOST = 6 + 8 + 10;

describe("the most points of a game (S10's Y)", () => {
  it("adds every round's maximum as its kind defines it; the tiebreak gives none", () => {
    expect(gameMaxPoints(soloGame(), QUIZ)).toBe(MOST);
  });

  it("is the same whatever was answered", () => {
    expect(gameMaxPoints(answer(soloGame(), "q1", pick("b")), QUIZ)).toBe(MOST);
  });

  it("counts up to a scoring round; a round that gives no points (the tiebreak's) counts all, never \"0 of 0\"", () => {
    expect(gameMaxPoints(soloGame(), QUIZ, "r1")).toBe(6);
    expect(gameMaxPoints(soloGame(), QUIZ, "r2")).toBe(6 + 8);
    expect(gameMaxPoints(soloGame(), QUIZ, "tb")).toBe(MOST);
    expect(gameMaxPoints(soloGame(), QUIZ, "no-such-round")).toBe(MOST);
  });
});

/** The solo game at its end with 4 points of round 1: q1 right, q5 typed "42" (proposed right, 2 points), q4 typed wrong. */
function endedWithFour(): GameState {
  // In the round's order: a question passed on the way is final.
  let game = answer(soloGame(), "q1", pick("b"));
  game = answer(game, "q4", typed("Rome"));
  game = answer(game, "q5", number("42"));
  game = move(goTo(game, "score r1"), { type: "soloMark", questionId: "q4", right: true });
  return goTo(game, "final");
}

describe("the final of a game played alone (S10)", () => {
  it('one place on the podium and the title "X of Y points" in English and Bulgarian', () => {
    const root = shown(finalView, endedWithFour());
    expect(root.querySelectorAll(".qp-podium-step")).toHaveLength(1);
    expect(root.querySelectorAll(".qp-rest-line")).toHaveLength(0);
    expect(root.querySelector(".qp-heading")?.textContent).toBe(`4 of ${String(MOST)} points`);
    expect(
      shown(finalView, endedWithFour(), { lang: "bg" }).querySelector(".qp-heading")?.textContent,
    ).toBe(`4 от ${String(MOST)} точки`);
  });

  it('no points at all: "0 of Y points", never "Nobody scored" or "Winner"', () => {
    expect(
      shown(finalView, goTo(soloGame(), "final")).querySelector(".qp-heading")?.textContent,
    ).toBe(`0 of ${String(MOST)} points`);
  });

  it("points typed by hand past the rounds' most (before the game became solo) read as the points alone", () => {
    const typedByHand = { ...goTo(soloGame(), "final"), scores: { r3: { t1: 99 } } };
    expect(shown(finalView, typedByHand).querySelector(".qp-heading")?.textContent).toBe(
      "99 points",
    );
  });

  it("a game of two teams still names its winner", () => {
    const game = { ...goTo(soloGame(2), "final"), scores: { r3: { t1: 3, t2: 1 } } };
    expect(shown(finalView, game).querySelector(".qp-heading")?.textContent).toBe("Winner");
  });
});

describe("the board of a game played alone", () => {
  it("has no mark of how the team moved (its column stays empty); a game of two keeps the marks", () => {
    const alone = goTo(answer(soloGame(), "q1", pick("b")), "board r1");
    const root = shown(boardView, alone);
    expect(root.querySelectorAll(".qp-board-row")).toHaveLength(1);
    expect(texts(root, ".qp-board-move")).toEqual([""]);
    expect(texts(root, "[data-board-total]")).toEqual(["1"]);
    const two = { ...goTo(soloGame(2), "board r1"), scores: { r1: { t1: 2, t2: 1 } } };
    expect(texts(shown(boardView, two), ".qp-board-move [aria-hidden]")).toEqual(["–", "–"]);
  });
});

/** A quiz of a laugh round (prizes 3 and 1) for some teams, and its game on a screen. */
function laughGame(teams: number, screen: string): { file: QuizFile; game: GameState } {
  const laugh: Round = {
    id: "rl",
    kind: "laugh",
    name: "Laugh",
    data: { first: 3, second: 1 },
    defaults: { seconds: 300, points: { value: 3 }, questionKind: "text", answerType: "none" },
    questions: [{ id: "ql", kind: "text", prompt: "A joke.", answer: { type: "none" } }],
  };
  const file = soloFile(teams);
  const withLaugh = { ...file, quiz: { ...file.quiz, rounds: [laugh] } };
  const game = createGame(withLaugh, { teamName: (n) => `Team ${String(n)}` });
  const index = game.screens.findIndex((one) => one.screen === screen);
  return { file: withLaugh, game: { ...game, index } };
}

describe('"Make the quizmaster laugh" with one team (S9)', () => {
  it("its rules and the points guide speak to a team with no rivals, in English and Bulgarian", () => {
    const { file, game } = laughGame(1, "rules");
    expect(texts(shown(rulesView, game, { file }), ".qp-intro-rule")).toEqual([
      "Think up one joke while the timer runs",
      "Tell it out loud or write it down",
      "Give yourself the points: first prize for a very funny joke, second for a funny one",
      "Not funny: 0 points",
    ]);
    expect(texts(shown(rulesView, game, { file, lang: "bg" }), ".qp-intro-rule")).toEqual([
      "Измислете един виц, докато тече таймерът",
      "Разкажете го на глас или го запишете",
      "Точките си давате сами: първата награда за много смешен виц, втората за смешен",
      "Не е смешен: 0 точки",
    ]);
    const tally = laughGame(1, "tally");
    const root = shown(tallyView, tally.game, { file: tally.file });
    expect(texts(root, ".qp-guide-label")).toEqual(["Very funny", "Funny", "Not funny"]);
    // The team still gives its own points with the stepper.
    expect(root.querySelectorAll(".qp-stepper")).toHaveLength(1);
  });

  it('two teams keep the two prizes and "only those two teams"', () => {
    const { file, game } = laughGame(2, "rules");
    expect(texts(shown(rulesView, game, { file }), ".qp-intro-rule")).toEqual([
      "Every team thinks up one joke while the timer runs",
      "One of the team tells it to everyone",
      "The quizmaster picks the two funniest",
      "Only those two teams score in this round",
    ]);
    const tally = laughGame(2, "tally");
    expect(texts(shown(tallyView, tally.game, { file: tally.file }), ".qp-guide-label")).toEqual([
      "The funniest",
      "Second place",
      "Everyone else",
    ]);
  });
});

describe("two windows (S12)", () => {
  /** Round 1's score screen after a refused "next": q5 waits for its mark. */
  const refused = (): GameState =>
    move(goTo(answer(soloGame(), "q5", number("41")), "score r1"), { type: "next", wide: true });

  it('the bubble of a refused "next" shows in the window with the controls, never in the room\'s window or a preview', () => {
    expect(refused().soloNudge).toBe(1);
    expect(shown(scoreView, refused()).querySelector(".qp-solo-gate .qp-bubble")).not.toBeNull();
    expect(
      shown(scoreView, refused(), { panel: true }).querySelector(".qp-solo-gate .qp-bubble"),
    ).not.toBeNull();
    const audience = shown(scoreView, refused(), { canEdit: false });
    expect(audience.querySelector(".qp-solo-gate .qp-bubble")).toBeNull();
    expect(audience.querySelectorAll("button")).toHaveLength(0);
  });

  it("the host's panel answers the question on its slide; a game of two teams has no answer there", () => {
    const panel = shown(questionView, goTo(soloGame(), "question q1"), { panel: true });
    expect(panel.className).toBe("qp-panel-slide");
    expect(panel.querySelectorAll("button.qp-solo-option")).toHaveLength(3);
    expect(
      shown(questionView, goTo(soloGame(), "question q4"), { panel: true }).querySelector(
        "input.qp-solo-field",
      ),
    ).not.toBeNull();
    expect(draw(questionView, goTo(soloGame(2), "question q1"), { panel: true })).toBeNull();
  });
});

describe("a hero alone on the board", () => {
  it("cheers for its points where a team that kept its place among others claps", () => {
    const reactions = (prev: readonly string[]): string[] =>
      plan(prev, prev).steps.flatMap((one) => (one.kind === "react" ? [one.anim] : []));
    expect(reactions(["t1"])).toEqual(["cheer"]);
    expect(reactions(["t1", "t2"])).toEqual(["clap", "clap"]);
  });
});
