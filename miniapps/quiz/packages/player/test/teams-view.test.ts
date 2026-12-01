// @vitest-environment jsdom
// The teams screen's own moves (views/teams.ts): "Add team" draws its hero with the window's one random source
// (`env.random`) against the teams as the last move left them, names it after its hero with the heroes on and
// "Team N" with them off (the lowest free number when that name is taken: never two teams of one name); a rename by a
// hero change also renames the team's remove button (WCAG 4.1.2); the host's switch "Heroes" over the teams (H-15) is
// the menu's setting, its hint read with it and, after a failed load, saying so.
import type { QuizFile } from "@simeonts/quizzard-quiz-core/play";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import type { Random } from "../src/game/cast.ts";
import type { Cast } from "../src/hero-cast.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { contextOf } from "../src/views/context.ts";
import { teamsView } from "../src/views/teams.ts";
import { newGame, quizFile } from "./helpers.ts";

/** The host's teams screen of `game`, the moves it made and a way to bring it up to date; `file` gives the stage's language. */
function hostTeams(game: GameState, random: Random, { file = quizFile([1]), cast }: { file?: QuizFile; cast?: Cast } = {}): { root: HTMLElement; actions: GameAction[]; sync: (state: GameState) => void } {
  const actions: GameAction[] = [];
  const env = createEnv({ file, dispatch: (action) => { actions.push(action); }, random, ...(cast ? { cast } : {}) });
  const drawn = teamsView.stage(contextOf(env, game, { canEdit: true, clock: null }));
  document.body.replaceChildren(drawn.element);
  return { root: drawn.element, actions, sync: (state) => drawn.sync?.(state) };
}

const addTeam = (root: HTMLElement): void => { root.querySelector<HTMLButtonElement>("[data-add-team]")?.click(); };

describe("Add team", () => {
  it("with the heroes off names the team \"Team N\", its hero still drawn with env.random", () => {
    const { root, actions } = hostTeams(newGame(), () => 0);
    addTeam(root);
    // The three teams of newGame() are the wizard, B1 and B2 (catalogue order): the first family without a team is the alien's.
    expect(actions).toEqual([{ type: "addTeam", name: "Team 4", hero: "alien" }]);
  });

  it("with the heroes on names it after a hero drawn against the teams after a hero change (sync)", () => {
    const game: GameState = { ...newGame(), heroes: true };
    const { root, actions, sync } = hostTeams(game, () => 0);
    // Team 1 (the wizard) becomes the alien: the wizard's family has no team now, so it comes first (the list as drawn would give the alien).
    const changed = step(step(game, { type: "setTeamName", teamId: "t1", name: "Resident" }), { type: "setHero", teamId: "t1", hero: "alien" });
    sync(changed);
    addTeam(root);
    expect(actions).toEqual([{ type: "addTeam", name: "Quizzard", hero: "wizard" }]);
  });

  it("with the heroes off takes the lowest free number when its own is taken: never a second \"Team 4\" after a removal", () => {
    const four = step(newGame([1], 4), { type: "removeTeam", teamId: "t2" });
    expect(four.teams.map((team) => team.name)).toEqual(["Team 1", "Team 3", "Team 4"]);
    const { root, actions } = hostTeams(four, () => 0);
    addTeam(root);
    expect(actions[0]).toMatchObject({ type: "addTeam", name: "Team 2" });
    // A typed name of the default form counts as taken too.
    const typed = hostTeams(step(newGame(), { type: "setTeamName", teamId: "t1", name: "Team 4" }), () => 0);
    addTeam(typed.root);
    expect(typed.actions[0]).toMatchObject({ type: "addTeam", name: "Team 1" });
    // In the stage's language.
    const bgFile = quizFile([1]);
    const bg = hostTeams(step(newGame([1], 3), { type: "setTeamName", teamId: "t3", name: "Отбор 4" }), () => 0, { file: { ...bgFile, quiz: { ...bgFile.quiz, language: "bg" } } });
    addTeam(bg.root);
    expect(bg.actions[0]).toMatchObject({ type: "addTeam", name: "Отбор 1" });
  });

  it("with the heroes off, any removes and adds keep every team's name its own", () => {
    fc.assert(fc.property(fc.array(fc.oneof(fc.constant("add"), fc.nat({ max: 11 })), { maxLength: 30 }), (moves) => {
      let game = newGame([1], 4);
      const { root, actions, sync } = hostTeams(game, () => 0);
      for (const move of moves) {
        if (move === "add") {
          actions.length = 0;
          addTeam(root);
          const [added] = actions;
          if (added) game = step(game, added);
        } else {
          game = step(game, { type: "removeTeam", teamId: game.teams[move % game.teams.length]?.id ?? "" });
        }
        sync(game);
        const names = game.teams.map((team) => team.name);
        expect(new Set(names).size, names.join(", ")).toBe(names.length);
      }
    }));
  });

  it("names a repeated hero with the lowest free number", () => {
    const game = step({ ...newGame(), heroes: true }, { type: "setTeamName", teamId: "t1", name: "Resident" });
    const { root, actions } = hostTeams(game, () => 0);
    addTeam(root);
    expect(actions).toEqual([{ type: "addTeam", name: "Resident (2)", hero: "alien" }]);
  });
});

describe("a renamed team", () => {
  it("renames its remove button too: its words and its tooltip", () => {
    const game = newGame();
    const { root, sync } = hostTeams(game, () => 0);
    const remove = root.querySelector('[data-team-remove="t2"]');
    expect(remove?.getAttribute("aria-label")).toBe("Remove Team 2");
    sync(step(game, { type: "setTeamName", teamId: "t2", name: "Owls" }));
    expect(remove?.getAttribute("aria-label")).toBe("Remove Owls");
    expect(remove?.getAttribute("title")).toBe("Remove Owls");
    sync(step(game, { type: "setTeamName", teamId: "t2", name: "" }));
    expect(remove?.getAttribute("aria-label")).toBe("Remove Team 2");
  });
});

describe("the switch Heroes over the host's teams (H-15)", () => {
  const box = (root: HTMLElement): HTMLInputElement => {
    const found = root.querySelector<HTMLInputElement>("input[data-heroes-switch]");
    if (!found) throw new Error("no heroes switch");
    return found;
  };

  it("shows the game's setting, named and with its hint, and dispatches the setting with the words of a default name", () => {
    const { root, actions } = hostTeams(newGame(), () => 0);
    expect(box(root).checked).toBe(false);
    expect(root.querySelector(".qp-teams-heroes")?.textContent).toBe("HeroesEach team gets a hero on stage.");
    box(root).click();
    expect(actions).toEqual([{ type: "setHeroes", value: true, teamName: "Team {{n}}" }]);
    const on = hostTeams({ ...newGame(), heroes: true }, () => 0);
    expect(box(on.root).checked).toBe(true);
    box(on.root).click();
    expect(on.actions).toEqual([{ type: "setHeroes", value: false, teamName: "Team {{n}}" }]);
  });

  it("has its hint read with it (also where a low wide screen hides the hint), each switch's hint its own", () => {
    const first = hostTeams(newGame(), () => 0).root;
    const hintOf = (root: HTMLElement): string => root.ownerDocument.getElementById(box(root).getAttribute("aria-describedby") ?? "")?.textContent ?? "";
    expect(hintOf(first)).toBe("Each team gets a hero on stage.");
    const env = createEnv({ file: quizFile([1]), dispatch: () => undefined });
    const panel = teamsView.panel?.(contextOf(env, newGame(), { canEdit: true, clock: null }));
    if (!panel) throw new Error("no host panel");
    document.body.append(panel.element); // the stage behind the host panel keeps its own switch
    expect(box(panel.element).getAttribute("aria-describedby")).not.toBe(box(first).getAttribute("aria-describedby"));
    expect(hintOf(panel.element)).toBe("Each team gets a hero on stage.");
  });

  it("after a failed load of the heroes says so and what to do, in place of its hint (as the menu's switch)", () => {
    const failed: Cast = { get: () => null, hasFailed: () => true, want: () => undefined, onReady: () => () => undefined, onFailed: () => () => undefined };
    const { root } = hostTeams({ ...newGame(), heroes: true }, () => 0, { cast: failed });
    expect(root.querySelector(".qp-teams-heroes")?.textContent).toBe("HeroesHeroes did not load. Reload the page when online.");
    expect(document.getElementById(box(root).getAttribute("aria-describedby") ?? "")?.textContent).toBe("Heroes did not load. Reload the page when online.");
  });

  it("is the host's only: the room's teams and the previews have none", () => {
    const env = createEnv({ file: quizFile([1]), dispatch: () => undefined });
    const drawn = teamsView.stage(contextOf(env, newGame(), { canEdit: false, clock: null }));
    expect(drawn.element.querySelector("[data-heroes-switch]")).toBeNull();
    const panel = teamsView.panel?.(contextOf(env, newGame(), { canEdit: true, clock: null }));
    expect(panel?.element.querySelector("[data-heroes-switch]")).not.toBeNull();
  });
});
