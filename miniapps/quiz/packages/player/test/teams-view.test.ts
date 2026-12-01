// @vitest-environment jsdom
// The teams screen's own moves (views/teams.ts): "Add team" draws its hero with the window's one random source
// (`env.random`) against the teams as the last move left them, names it after its hero with the heroes on and
// "Team N" with them off; a rename by a hero change also renames the team's remove button (WCAG 4.1.2); the
// host's switch "Heroes" over the teams (H-15) is the menu's setting.
import { describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import type { Random } from "../src/game/cast.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { contextOf } from "../src/views/context.ts";
import { teamsView } from "../src/views/teams.ts";
import { newGame, quizFile } from "./helpers.ts";

/** The host's teams screen of `game`, the moves it made and a way to bring it up to date. */
function hostTeams(game: GameState, random: Random): { root: HTMLElement; actions: GameAction[]; sync: (state: GameState) => void } {
  const actions: GameAction[] = [];
  const env = createEnv({ file: quizFile([1]), dispatch: (action) => { actions.push(action); }, random });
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

  it("is the host's only: the room's teams and the previews have none", () => {
    const env = createEnv({ file: quizFile([1]), dispatch: () => undefined });
    const drawn = teamsView.stage(contextOf(env, newGame(), { canEdit: false, clock: null }));
    expect(drawn.element.querySelector("[data-heroes-switch]")).toBeNull();
    const panel = teamsView.panel?.(contextOf(env, newGame(), { canEdit: true, clock: null }));
    expect(panel?.element.querySelector("[data-heroes-switch]")).not.toBeNull();
  });
});
