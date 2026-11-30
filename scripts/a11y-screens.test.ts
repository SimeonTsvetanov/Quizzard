// Unit tests for scripts/a11y-screens.ts (PLAN T-13): the vendored scenarios as Quizzard runs them, and the
// quiz player's heroes scenarios (HEROES-PLAN H-11).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { QUIZ_HEROES_SCREENS, VENDORED_SCREENS, quizzardScreens, type Screen } from "./a11y-screens.ts";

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
  it("checks the teams screen, the hero picker, the board, the tiebreak and the award ceremony", () => {
    expect(QUIZ_HEROES_SCREENS.map(({ name }) => name)).toEqual(["quiz:heroes-teams", "quiz:heroes-picker", "quiz:heroes-board", "quiz:heroes-tie", "quiz:heroes-final"]);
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

  it("moves on the stage by keyboard only, and lets every scene play out before the check", () => {
    for (const { name, actions } of QUIZ_HEROES_SCREENS) {
      const play = actions.findIndex((action) => action["click"] === "[data-play-quiz]");
      expect(actions.slice(play + 1).filter((action) => "click" in action), name).toEqual([]);
      if (/board|tie|final/.test(name)) expect(Number(actions.at(-1)?.["wait"]), name).toBeGreaterThanOrEqual(3000);
    }
    const board = QUIZ_HEROES_SCREENS.find(({ name }) => name === "quiz:heroes-board");
    expect(Number(board?.actions.at(-1)?.["wait"])).toBeGreaterThanOrEqual(7900); // the longest planned chain
  });
});
