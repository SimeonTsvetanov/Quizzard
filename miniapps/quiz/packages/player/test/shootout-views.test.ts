// @vitest-environment jsdom
// The shootout's views (TIEBREAK-PLAN §5.3, TB-07): a question's own result shows only from its reveal on
// (marks typed before it change nothing that shows, so a field keeps its caret), the tracker's dots, the
// tie screen after the questions ran out, the slide's top line and the rounds' numbering without the tiebreak.
import { describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameAction, GameState, ShootMark } from "../src/game/state.ts";
import type { HeroesApi } from "../src/hero-types.ts";
import { heroes } from "../src/heroes/index.ts";
import { step } from "../src/game/step.ts";
import { contextOf } from "../src/views/context.ts";
import { roundLine } from "../src/views/parts.ts";
import { shootDigest, shownOutcome } from "../src/views/shootout-parts.ts";
import { screenNames, tiebreakFile, tiebreakGame, tiebreakQuestion } from "./helpers.ts";

const TIEBREAK = [tiebreakQuestion(1, 1989), { ...tiebreakQuestion(2, 206), prompt: "" }, tiebreakQuestion(3, 88), tiebreakQuestion(4, null)];
const play = (state: GameState, ...actions: GameAction[]): GameState => actions.reduce((game, action) => step(game, action), state);
const env = createEnv({ file: tiebreakFile([1], TIEBREAK), dispatch: () => undefined });

/** Teams t1 and t2 level on 5, t3 on 2; the game on the screen named (see `screenNames`). */
function levelAt(name: string, points: readonly number[] = [5, 5, 2]): GameState {
  const game = play(tiebreakGame([1], TIEBREAK, points.length), ...points.map((value, index): GameAction => ({ type: "setScore", roundId: "r1", teamId: `t${String(index + 1)}`, value })));
  return step(game, { type: "jump", index: screenNames(game).indexOf(name) });
}

const marks = (state: GameState, questionId: string, given: Readonly<Record<string, ShootMark>>): GameState =>
  play(state, ...Object.entries(given).map(([teamId, value]): GameAction => ({ type: "shootMark", questionId, teamId, value })));

/** The stage view of the game's screen, as the host (with controls) or the room draws it. */
function draw(state: GameState, canEdit = false): HTMLElement {
  const context = contextOf(env, state, { canEdit, clock: null, isLive: true });
  return (env.views.get(context.screen.screen)?.stage(context).element) ?? document.createElement("div");
}

describe("the answer screen", () => {
  it("before the reveal: the numbers come in, but no scorer, no knock-out, no new dot and no result", () => {
    const game = marks(levelAt("shootout-answer tb1"), "tb1", { t1: 1990, t2: false });
    const view = draw(game);
    expect([...view.querySelectorAll("[data-shoot-team]")].map((row) => row.getAttribute("data-shoot-team"))).toEqual(["t1", "t2"]);
    expect(view.querySelector('[data-shoot-guess="t1"]')?.textContent).toBe("1990");
    expect(view.querySelector('[data-shoot-guess="t2"]')?.textContent).toBe("No answer");
    expect(view.querySelectorAll("[data-scored], [data-out], [data-shoot-result], [data-shoot-answer]")).toHaveLength(0);
    expect([...view.querySelectorAll('[data-track-team="t1"] .qp-shoot-dot')].map((dot) => dot.getAttribute("data-dot"))).toEqual(["todo", "todo", "todo"]);
    expect(view.querySelector(".quiz-slide-round, .qp-kicker")?.textContent).toBe("Tiebreak · Question 1");
  });

  it("at the reveal: the answer, how far each number was, the scorer and the winner", () => {
    const game = step(marks(levelAt("shootout-answer tb1"), "tb1", { t1: 1990, t2: 2000 }), { type: "reveal" });
    const view = draw(game);
    expect(view.querySelector("[data-shoot-answer]")?.textContent).toContain("1989");
    expect(view.querySelector('[data-shoot-team="t1"]')?.hasAttribute("data-scored")).toBe(true);
    expect(view.querySelector('[data-shoot-team="t2"] .qp-shoot-verdict')?.textContent).toBe("11 off");
    expect(view.querySelector("[data-shoot-result]")?.textContent).toBe("Team 1 win the tiebreak!");
    expect(view.querySelector('[data-track-team="t1"]')?.hasAttribute("data-winner")).toBe(true);
  });

  it("a mark typed before the reveal keeps the view's structure; after it, it draws the result again", () => {
    const before = levelAt("shootout-answer tb1");
    expect(shootDigest(marks(before, "tb1", { t1: 1990 }))).toBe(shootDigest(before));
    const revealed = step(before, { type: "reveal" });
    expect(shootDigest(marks(revealed, "tb1", { t1: 1990 }))).not.toBe(shootDigest(revealed));
  });

  it("the host gets a field and “No answer” per team on a number, right and wrong otherwise; the room gets none", () => {
    const host = draw(levelAt("shootout-answer tb1"), true);
    expect(host.querySelectorAll("[data-shoot-field], [data-shoot-none]")).toHaveLength(4);
    expect(host.querySelector("[data-shoot-skip]")).not.toBeNull();
    expect(draw(levelAt("shootout-answer tb1")).querySelectorAll("input, button")).toHaveLength(0);
    expect(draw(levelAt("shootout-answer tb4"), true).querySelectorAll("[data-shoot-right], [data-shoot-wrong]")).toHaveLength(4);
  });

  it("the host's hint tells what to do until the question counts, then it is gone (the skip stays while nobody won)", () => {
    const before = levelAt("shootout-answer tb1");
    expect(draw(before, true).querySelector(".qp-hint")?.textContent).toBe("Type each team's number, then show the answer: the closest wins.");
    expect(draw(levelAt("shootout-answer tb4"), true).querySelector(".qp-hint")?.textContent).toBe("Show the answer, then mark who got it right.");
    const level = draw(step(marks(before, "tb1", { t1: 1990, t2: 1988 }), { type: "reveal" }), true);
    expect([level.querySelector(".qp-hint"), level.querySelector("[data-shoot-skip]") !== null]).toEqual([null, true]);
    expect(draw(step(marks(before, "tb1", { t1: 1990 }), { type: "reveal" }), true).querySelector(".qp-hint")).not.toBeNull();
  });

  it("C-03: once the tiebreak has a winner, “Skip to the tie screen” is gone on the stage and in the panel", () => {
    const won = step(marks(levelAt("shootout-answer tb1"), "tb1", { t1: 1990, t2: 2000 }), { type: "reveal" });
    expect(draw(won, true).querySelector("[data-shoot-skip]")).toBeNull();
    const panel = env.views.get("shootout-answer")?.panel?.(contextOf(env, won, { canEdit: true, clock: null, isLive: true }));
    expect(panel?.element.querySelector("[data-shoot-skip]")).toBeNull();
  });

  it("the host's field: at most 32 characters, described by its “read as” line, and “true” invalid when it is no number", () => {
    const host = draw(levelAt("shootout-answer tb1"), true);
    document.body.append(host);
    const field = host.querySelector<HTMLInputElement>('[data-shoot-field="t1"]');
    const read = host.querySelector('[data-shoot-read="t1"]');
    expect([field?.maxLength, read?.hasAttribute("aria-live")]).toEqual([32, false]);
    expect(field?.getAttribute("aria-describedby")).toBe(read?.id);
    if (!field) throw new Error("no field");
    field.value = "abc";
    field.dispatchEvent(new Event("input"));
    expect([field.getAttribute("aria-invalid"), read?.textContent]).toEqual(["true", "Not a number"]);
    field.value = "1990";
    field.dispatchEvent(new Event("input"));
    expect([field.hasAttribute("aria-invalid"), read?.textContent]).toEqual([false, "read as 1990"]);
    host.remove();
  });

  it("the host's field in a German game reads a decimal comma and dot groups, and refuses an English decimal", () => {
    const file = tiebreakFile([1], TIEBREAK);
    const german = createEnv({ file: { ...file, quiz: { ...file.quiz, language: "de" } }, dispatch: () => undefined });
    const context = contextOf(german, levelAt("shootout-answer tb1"), { canEdit: true, clock: null, isLive: true });
    const host = german.views.get(context.screen.screen)?.stage(context).element ?? document.createElement("div");
    document.body.append(host);
    const field = host.querySelector<HTMLInputElement>('[data-shoot-field="t1"]');
    const read = host.querySelector('[data-shoot-read="t1"]');
    if (!field) throw new Error("no field");
    const typed = (text: string): [string | null, string | null | undefined] => {
      field.value = text;
      field.dispatchEvent(new Event("input"));
      return [field.getAttribute("aria-invalid"), read?.textContent];
    };
    expect(typed("1.989,5")).toEqual([null, "gelesen als 1989,5"]);
    expect(typed("12.345")).toEqual([null, "gelesen als 12.345"]);
    expect(typed("1989.5")).toEqual(["true", "Keine Zahl"]);
    host.remove();
  });

  it("still level after the last question: the questions are used up, not “next question”", () => {
    let game = marks(levelAt("shootout-answer tb1"), "tb1", { t1: 1990, t2: 1988 });
    game = marks(game, "tb3", { t1: 90, t2: 86 });
    expect(draw(step(step(game, { type: "jump", index: screenNames(game).indexOf("shootout-answer tb3") }), { type: "reveal" })).querySelector("[data-shoot-result]")?.textContent).toBe("Still level — next question.");
    game = marks(game, "tb4", { t1: true, t2: true });
    const last = step(step(game, { type: "jump", index: screenNames(game).indexOf("shootout-answer tb4") }), { type: "reveal" });
    expect(draw(last).querySelector("[data-shoot-result]")?.textContent).toBe("Still level — the tiebreak questions are used up.");
  });

  it("three teams: a team knocked out shows “Out” on the next question, without controls", () => {
    const game = marks(levelAt("shootout-answer tb1", [5, 5, 5]), "tb1", { t1: 1990, t2: 1988, t3: 2000 });
    const next = step(game, { type: "jump", index: screenNames(game).indexOf("shootout-answer tb3") });
    expect(shownOutcome(next).alive).toEqual(["t1", "t2"]);
    const view = draw(next, true);
    expect(view.querySelector('[data-shoot-team="t3"]')?.hasAttribute("data-gone")).toBe(true);
    expect(view.querySelector('[data-shoot-team="t3"]')?.textContent).toContain("Out");
    expect(view.querySelectorAll('[data-shoot-team="t3"] input, [data-shoot-team="t3"] button')).toHaveLength(0);
    expect(view.querySelector('[data-track-team="t3"]')?.hasAttribute("data-out")).toBe(true);
  });
});

describe("the opening and the questions", () => {
  it("the opening names the level teams and the rules; the knock-out rule only from three teams", () => {
    expect(draw(levelAt("shootout tb")).textContent).toContain("2 teams are level on 5 points");
    expect(draw(levelAt("shootout tb")).textContent).not.toContain("is out");
    expect(draw(levelAt("shootout tb", [5, 5, 5])).textContent).toContain("a team that misses while others score is out");
  });

  it("a question's slide: “Tiebreak · Question n” by its place among the questions played, no points", () => {
    // tb2 has no text: it is left out, so tb3 is the second question played.
    const view = draw(levelAt("shootout-question tb3"));
    expect(view.querySelector("[data-slide-title]")?.textContent).toBe("Tiebreak · Question 2");
    expect(view.querySelectorAll("[data-slide-points], [data-slide-number]")).toHaveLength(0);
  });
});

describe("the tie screen after the tiebreak questions", () => {
  it("used up: only the teams still in, and why the tie screen shows", () => {
    let game = marks(levelAt("shootout-answer tb1", [5, 5, 5]), "tb1", { t1: 1990, t2: 1988, t3: 2000 });
    game = marks(game, "tb3", { t1: 90, t2: 86 });
    game = marks(game, "tb4", { t1: true, t2: true });
    const tie = draw(step(game, { type: "jump", index: screenNames(game).indexOf("tie") }), true);
    expect([...tie.querySelectorAll("[data-tie-team]")].map((card) => card.getAttribute("data-tie-team"))).toEqual(["t1", "t2"]);
    expect(tie.querySelector("[data-tie-ran-out]")?.textContent).toBe("The tiebreak questions are used up. Name the winner or add points.");
    expect(tie.querySelector(".qp-hint")).toBeNull();
  });

  it("skipped: the teams level on first place and the plain hint", () => {
    const tie = draw(play(levelAt("shootout tb"), { type: "shootSkip", value: true }), true);
    expect(tie.getAttribute("data-view")).toBe("tie");
    expect(tie.querySelectorAll("[data-tie-team]")).toHaveLength(2);
    expect(tie.querySelector(".qp-hint")?.textContent).toBe("Name the winner or add points.");
  });

  it("skipped: the host can play the tiebreak questions after all; the room cannot, and without a skip nobody can", () => {
    const sent: GameAction[] = [];
    const spyEnv = createEnv({ file: tiebreakFile([1], TIEBREAK), dispatch: (action) => { sent.push(action); } });
    const skipped = play(levelAt("shootout tb"), { type: "shootSkip", value: true });
    const drawWith = (state: GameState, canEdit: boolean): HTMLElement => {
      const context = contextOf(spyEnv, state, { canEdit, clock: null, isLive: true });
      return spyEnv.views.get(context.screen.screen)?.stage(context).element ?? document.createElement("div");
    };
    drawWith(skipped, true).querySelector<HTMLButtonElement>("[data-shoot-replay]")?.click();
    expect(sent).toEqual([{ type: "shootSkip", value: false }]);
    expect(drawWith(skipped, false).querySelector("[data-shoot-replay]")).toBeNull();
    const used = draw(step(levelAt("shootout tb"), { type: "jump", index: screenNames(skipped).indexOf("tie") }), true);
    expect(used.querySelector("[data-shoot-replay]")).toBeNull();
  });
});

describe("C-13: the final result says how a tie for first place was settled", () => {
  const line = (state: GameState): string | null | undefined => draw(step(state, { type: "jump", index: screenNames(state).indexOf("final") })).querySelector("[data-final-tie]")?.textContent;

  it("the shootout's winner, the team the host named, and nothing when first place was won on points", () => {
    const won = step(marks(levelAt("shootout-answer tb1"), "tb1", { t1: 2000, t2: 1990 }), { type: "reveal" });
    expect(line(won)).toBe("Team 2 win the tiebreak!");
    expect(line(play(levelAt("shootout tb"), { type: "shootSkip", value: true }, { type: "pickWinner", teamId: "t1" }))).toBe("Named the winner after a tie: Team 1");
    expect(line(levelAt("title", [6, 5, 2]))).toBeUndefined();
    expect(line(levelAt("title"))).toBeUndefined();
  });
});

describe("E-11: the menu's Tie tile", () => {
  it("is listed for teams and left out for a game played alone (its tie screen never shows)", () => {
    const tileOf = (state: GameState) => env.views.get("tie")?.tile?.(contextOf(env, state, { canEdit: false, clock: null }));
    expect(tileOf(levelAt("title"))?.name).toBe("Tie");
    expect(tileOf(tiebreakGame([1], TIEBREAK, 1))).toBeNull();
  });
});

describe("rounds are counted without the tiebreak", () => {
  it("the title's summary and a round's line leave it out", () => {
    const tiebreak = env.file.quiz.rounds.at(-1);
    expect(draw(levelAt("title")).textContent).toContain("1 round");
    const place = roundLine(env, env.file.quiz.rounds[0])[1];
    expect(place instanceof Node ? place.textContent : place).toMatch(/^1\/1/);
    expect(roundLine(env, tiebreak)).toEqual(["Tiebreak"]);
  });
});

describe("what the shootout hands its heroes (TIEBREAK-PLAN §6)", () => {
  /** The heroes' data of the game's screen, drawn on a live stage that showed `before` last. */
  const heroesOf = (state: GameState, before: GameState | null = null) => {
    const context = contextOf(env, state, { canEdit: false, clock: null, isLive: true, before });
    return env.views.get(context.screen.screen)?.stage(context).heroes?.shootout;
  };

  it("the opening: every team level on first place, in entry order, and no result", () => {
    expect(heroesOf(levelAt("shootout tb", [5, 2, 5]))).toEqual({ teams: ["t1", "t3"] });
  });

  it("marks typed at step 0, then the reveal: the result and `react`, once", () => {
    const marked = marks(levelAt("shootout-answer tb1"), "tb1", { t1: 1990, t2: 2000 });
    // Before the reveal the heroes get no result: the marks are final, but the room has not seen them.
    expect(heroesOf(marked, levelAt("shootout-answer tb1"))).toEqual({ teams: ["t1", "t2"] });
    const revealed = step(marked, { type: "reveal" });
    expect(heroesOf(revealed, marked)).toEqual({ teams: ["t1", "t2"], scored: ["t1"], out: [], winner: "t1", react: true });
    // Drawn again with nothing new (a redraw, a score elsewhere): no reaction.
    expect(heroesOf(revealed, revealed)?.react).toBeUndefined();
    // A first draw (a reload) or an arrival from another screen at step 1: the end state.
    expect(heroesOf(revealed)?.react).toBeUndefined();
    expect(heroesOf(revealed, levelAt("final"))?.react).toBeUndefined();
  });

  it("a mark corrected after the reveal that changes the result reacts again; a question that does not count gives nothing", () => {
    const revealed = step(marks(levelAt("shootout-answer tb1", [5, 5, 5]), "tb1", { t1: 1990, t2: 1988, t3: 2000 }), { type: "reveal" });
    const fixed = marks(revealed, "tb1", { t3: 1989 });
    expect(heroesOf(fixed, revealed)).toEqual({ teams: ["t1", "t2", "t3"], scored: ["t3"], out: [], winner: "t3", react: true });
    const cleared = play(revealed, { type: "shootMark", questionId: "tb1", teamId: "t3", value: null });
    expect(heroesOf(cleared, revealed)).toEqual({ teams: ["t1", "t2", "t3"] });
  });

  it("the shown winner's row wears the crown when the heroes are here", () => {
    const revealed = step(marks(levelAt("shootout-answer tb1"), "tb1", { t1: 1990, t2: 2000 }), { type: "reveal" });
    expect(draw(revealed).querySelector(".qp-tie-crown")).toBeNull();
    const withHeroes = { ...env, cast: { ...env.cast, get: (): HeroesApi => heroes } };
    const context = contextOf(withHeroes, { ...revealed, heroes: true }, { canEdit: false, clock: null, isLive: true });
    const view = withHeroes.views.get("shootout-answer")?.stage(context).element;
    expect(view?.querySelectorAll(".qp-tie-crown")).toHaveLength(1);
    expect(view?.querySelector('[data-shoot-team="t1"] .qp-shoot-hero > .qp-tie-crown')).not.toBeNull();
  });
});
