// The views' way to their heroes (views/heroes.ts, heroes PLAN §3.1–3.2): how a view's heroes move (`heroMode`),
// the API only while the game has them on, and the part of the redraw key they add. Pure functions of the game
// and the view's context. (The reactions to a change of the same screen are the heroes' own: H-09.)
import { describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import { createCast } from "../src/hero-cast.ts";
import type { HeroesApi } from "../src/hero-types.ts";
import type { GameState } from "../src/game/state.ts";
import { contextOf } from "../src/views/context.ts";
import { heroMode, heroesApi, heroesKey, heroesOn } from "../src/views/heroes.ts";
import { newGame, quizFile } from "./helpers.ts";

const game: GameState = { ...newGame(), heroes: true };
describe("heroMode and the API", () => {
  const api: HeroesApi = { figure: () => { throw new Error("not drawn here"); }, teams: () => { throw new Error("not drawn here"); }, scene: () => undefined };
  const env = createEnv({ file: quizFile([2, 1]), dispatch: () => undefined, cast: createCast(api) });

  it("plays only on a live stage that arrived; ends on a first draw; stands still off the live stage", () => {
    expect(heroMode(contextOf(env, game, { canEdit: false, clock: null, isLive: true, arrived: true }))).toBe("play");
    expect(heroMode(contextOf(env, game, { canEdit: false, clock: null, isLive: true }))).toBe("end");
    expect(heroMode(contextOf(env, game, { canEdit: true, clock: null, arrived: true }))).toBe("still");
  });

  it("gives the API only while the game has the heroes on", () => {
    const on = contextOf(env, game, { canEdit: false, clock: null });
    const off = contextOf(env, newGame(), { canEdit: false, clock: null });
    expect(heroesOn(on)).toBe(true);
    expect(heroesApi(on)).toBe(api);
    expect(heroesOn(off)).toBe(false);
    expect(heroesApi(off)).toBeNull();
    expect(heroesApi(contextOf(createEnv({ file: quizFile([1]), dispatch: () => undefined }), game, { canEdit: false, clock: null }))).toBeNull();
  });

  it("the redraw key part names the setting and whether the heroes are here", () => {
    expect(heroesKey(env, game)).toBe("heroes:on:ready");
    expect(heroesKey(env, newGame())).toBe("heroes:off:ready");
    expect(heroesKey(createEnv({ file: quizFile([1]), dispatch: () => undefined }), game)).toBe("heroes:on:waiting");
  });
});
