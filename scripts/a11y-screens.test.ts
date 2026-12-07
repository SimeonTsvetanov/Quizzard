// Unit tests for scripts/a11y-screens.ts (PLAN T-13): the vendored scenarios as Quizmage runs them, and the
// quiz player's heroes scenarios (HEROES-PLAN H-11) and its shootout (TIEBREAK-PLAN TB-09).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { QUIZ_HEROES_SCREENS, QUIZ_TIEBREAK_SCREENS, VENDORED_SCREENS, quizzardScreens, type Screen } from "./a11y-screens.ts";

describe("quizzardScreens", () => {
  it("keeps only the mini-app's own scenarios, each opened from Home by its card", () => {
    const screens: Screen[] = [
      { name: "players", scope: "miniapp", actions: [{ fill: "input", text: "Ana" }] },
      { name: "menu", scope: "shell", actions: [{ click: "[data-menu-open]" }] },
      { name: "unscoped", actions: [] },
    ];
    expect(quizzardScreens("scores", screens)).toEqual([
      { name: "scores:players", scope: "miniapp", actions: [{ click: '[data-card="scores"]' }, { wait: 600 }, { fill: "input", text: "Ana" }] },
    ]);
  });

  it("GG Counter's file has scenarios of its screen (the submodule is checked out)", () => {
    const file = new URL(`../${VENDORED_SCREENS["scores"] ?? ""}`, import.meta.url);
    const screens = quizzardScreens("scores", JSON.parse(readFileSync(file, "utf8")) as Screen[]);
    expect(screens.length).toBeGreaterThan(5);
    expect(screens.every(({ actions }) => actions[0]?.["click"] === '[data-card="scores"]')).toBe(true);
  });
});

describe("QUIZ_HEROES_SCREENS", () => {
  it("checks the teams screen without heroes, then with them: the teams screen, the hero picker, the board, the tiebreak and the award ceremony", () => {
    expect(QUIZ_HEROES_SCREENS.map(({ name }) => name)).toEqual(["quiz:teams", "quiz:heroes-teams", "quiz:heroes-picker", "quiz:heroes-board", "quiz:heroes-tie", "quiz:heroes-final"]);
    expect(QUIZ_HEROES_SCREENS.every(({ scope }) => scope === "miniapp")).toBe(true);
  });

  it("each opens the quiz from Home, makes its own quiz and plays it on to the teams screen", () => {
    for (const { actions } of QUIZ_HEROES_SCREENS) {
      expect(actions[0]).toEqual({ click: '[data-card="quiz"]' });
      const play = actions.findIndex((action) => action["click"] === "[data-play-quiz]");
      expect(actions.slice(0, play).some((action) => action["click"] === "[data-new-quiz]")).toBe(true);
      expect(actions.slice(play).find((action) => "press" in action)).toEqual({ press: "Space" });
    }
  });

  it("moves on the stage by keyboard only, the heroes switched on (a new game has them off) by the one click that lets the focus go", () => {
    for (const { name, actions } of QUIZ_HEROES_SCREENS) {
      const play = actions.findIndex((action) => action["click"] === "[data-play-quiz]");
      const clicks = actions.slice(play + 1).filter((action) => "click" in action);
      expect(clicks, name).toEqual(name === "quiz:teams" ? [] : [{ click: "input[data-heroes-switch]" }]);
      // The heroes' chunk comes before the next key or the check.
      const switched = actions.findIndex((action) => action["click"] === "input[data-heroes-switch]");
      if (name !== "quiz:teams") expect(actions[switched + 1], name).toEqual({ wait: 900 });
    }
  });

  it("lets every scene play out before the check", () => {
    for (const { name, actions } of QUIZ_HEROES_SCREENS) {
      if (/board|tie|final/.test(name)) expect(Number(actions.at(-1)?.["wait"]), name).toBeGreaterThanOrEqual(3000);
    }
    const board = QUIZ_HEROES_SCREENS.find(({ name }) => name === "quiz:heroes-board");
    expect(Number(board?.actions.at(-1)?.["wait"])).toBeGreaterThanOrEqual(7900); // the longest planned chain
  });
});

describe("QUIZ_TIEBREAK_SCREENS", () => {
  /** Where the stage takes over: after "Play anyway" (the two empty tiebreak questions are left out of the game). */
  const onStage = (actions: Screen["actions"]): number => actions.findIndex((action) => action["click"] === "[data-unfinished-go]");

  it("checks the shootout's opening, the host's answer screen and the tie screen after it", () => {
    expect(QUIZ_TIEBREAK_SCREENS.map(({ name }) => name)).toEqual(["quiz:tiebreak-opening", "quiz:tiebreak-answer", "quiz:tiebreak-tie"]);
    expect(QUIZ_TIEBREAK_SCREENS.every(({ scope }) => scope === "miniapp")).toBe(true);
  });

  it("each makes its own quiz with tiebreak questions, a year in the first, before Play", () => {
    for (const { name, actions } of QUIZ_TIEBREAK_SCREENS) {
      const play = actions.findIndex((action) => action["click"] === "[data-play-quiz]");
      const made = actions.slice(0, play);
      expect(made.some((action) => action["click"] === "[data-new-quiz]"), name).toBe(true);
      expect(made.findIndex((action) => action["click"] === "[data-add-tiebreak]"), name).toBeGreaterThan(made.findIndex((action) => action["click"] === "[data-done]"));
      expect(made.find((action) => action["fill"] === "[data-number-answer]"), name).toEqual({ fill: "[data-number-answer]", text: "1989" });
      expect(onStage(actions), name).toBe(play + 1);
    }
  });

  it("switches the heroes on, makes two teams level, then moves on the stage by keyboard only, the opening played to its end", () => {
    for (const { name, actions } of QUIZ_TIEBREAK_SCREENS) {
      const stage = actions.slice(onStage(actions) + 1);
      expect(stage.filter((action) => "click" in action), name).toEqual([{ click: "input[data-heroes-switch]" }]);
      expect(stage.filter((action) => action["fill"] === '[data-cell^="t1:"]' || action["fill"] === '[data-cell^="t2:"]').map((action) => action["text"]), name).toEqual(["1", "1"]);
    }
    const opening = QUIZ_TIEBREAK_SCREENS.find(({ name }) => name === "quiz:tiebreak-opening");
    expect(Number(opening?.actions.at(-1)?.["wait"])).toBeGreaterThanOrEqual(3600); // the march ends at about 3.6 s
  });
});
