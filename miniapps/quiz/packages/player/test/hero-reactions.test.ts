// What the heroes react to on a redraw of the same screen (views/heroes.ts `reactions`, heroes PLAN §3.1)
// and how a view's heroes move (`heroMode`): pure functions of the game and the view's context.
import { describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { createCast } from "../src/hero-cast.ts";
import type { HeroesApi } from "../src/hero-types.ts";
import { contextOf } from "../src/views/context.ts";
import { heroMode, heroesApi, heroesKey, heroesOn, reactions } from "../src/views/heroes.ts";
import { newGame, quizFile } from "./helpers.ts";

const game = newGame();
const said = (before: GameState | null, state: GameState): string[] => reactions(before, state).map(({ kind, teamId }) => `${kind} ${teamId}`);

describe("reactions", () => {
  it("a first draw and an unchanged game react to nothing", () => {
    expect(said(null, game)).toEqual([]);
    expect(said(game, game)).toEqual([]);
    expect(said(game, step(game, { type: "next" }))).toEqual([]);
  });

  it("an added team, a changed hero, a new name", () => {
    const added = step(game, { type: "addTeam", name: "Owls" });
    const newId = added.teams.at(-1)?.id ?? "";
    expect(said(game, added)).toEqual([`added ${newId}`]);
    expect(said(game, step(game, { type: "setHero", teamId: "t2", hero: "duck" }))).toEqual(["hero t2"]);
    expect(said(game, step(game, { type: "setTeamName", teamId: "t1", name: "Foxes" }))).toEqual(["renamed t1"]);
  });

  it("a colour change alone counts as a new hero", () => {
    const recoloured: GameState = { ...game, teams: game.teams.map((team) => (team.id === "t3" ? { ...team, colour: 11 } : team)) };
    expect(said(game, recoloured)).toEqual(["hero t3"]);
  });

  it("a tiebreak point added, not taken away", () => {
    const plus = step(game, { type: "addBonus", teamId: "t1", by: 1 });
    expect(said(game, plus)).toEqual(["tiePoint t1"]);
    expect(said(plus, game)).toEqual([]);
  });

  it("a winner picked or changed, not cleared", () => {
    const picked = step(game, { type: "pickWinner", teamId: "t2" });
    expect(said(game, picked)).toEqual(["winner t2"]);
    expect(said(picked, step(picked, { type: "pickWinner", teamId: "t3" }))).toEqual(["winner t3"]);
    expect(said(picked, step(picked, { type: "pickWinner", teamId: null }))).toEqual([]);
  });

  it("a removed team reacts to nothing", () => {
    expect(said(game, step(game, { type: "removeTeam", teamId: "t3" }))).toEqual([]);
  });
});

describe("heroMode and the API", () => {
  const api: HeroesApi = { figure: () => { throw new Error("not drawn here"); }, teams: () => { throw new Error("not drawn here"); }, board: () => { throw new Error("not drawn here"); } };
  const env = createEnv({ file: quizFile([2, 1]), dispatch: () => undefined, cast: createCast(api) });

  it("plays only on a live stage that arrived; ends on a first draw; stands still off the live stage", () => {
    expect(heroMode(contextOf(env, game, { canEdit: false, clock: null, isLive: true, arrived: true }))).toBe("play");
    expect(heroMode(contextOf(env, game, { canEdit: false, clock: null, isLive: true }))).toBe("end");
    expect(heroMode(contextOf(env, game, { canEdit: true, clock: null, arrived: true }))).toBe("still");
  });

  it("gives the API only while the game has the heroes on", () => {
    const on = contextOf(env, game, { canEdit: false, clock: null });
    const off = contextOf(env, { ...game, heroes: false }, { canEdit: false, clock: null });
    expect(heroesOn(on)).toBe(true);
    expect(heroesApi(on)).toBe(api);
    expect(heroesOn(off)).toBe(false);
    expect(heroesApi(off)).toBeNull();
    expect(heroesApi(contextOf(createEnv({ file: quizFile([1]), dispatch: () => undefined }), game, { canEdit: false, clock: null }))).toBeNull();
  });

  it("the redraw key part names the setting and whether the heroes are here", () => {
    expect(heroesKey(env, game)).toBe("heroes:on:ready");
    expect(heroesKey(env, { ...game, heroes: false })).toBe("heroes:off:ready");
    expect(heroesKey(createEnv({ file: quizFile([1]), dispatch: () => undefined }), game)).toBe("heroes:on:waiting");
  });
});
