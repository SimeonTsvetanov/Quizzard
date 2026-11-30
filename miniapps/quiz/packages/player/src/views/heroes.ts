// The views' way to their heroes (heroes PLAN §3.1–3.2): whether a game has them on, how a hero element
// moves where it is drawn, and the API when it is here. The reactions to a change of the same screen are the
// heroes' own (the teams list compares `before` itself; the tie's in H-09), so no main code carries them.
// Thin on purpose: with the heroes off or not loaded every call says so (null, "off") and the views draw
// today's screens untouched.
import type { GameState } from "../game/state.ts";
import type { HeroesApi, HeroMode } from "../hero-types.ts";
import type { PlayEnv, ViewContext } from "./context.ts";

export type { HeroMode } from "../hero-types.ts";

/**
 * Returns whether a game shows heroes (left out = on, unlike `sound`, where left out = off).
 * @param state - the game
 */
export function heroesShown(state: GameState): boolean {
  return state.heroes !== false;
}

/**
 * Returns whether the view's game has the heroes on.
 * @param context - the view's context
 */
export function heroesOn(context: ViewContext): boolean {
  return heroesShown(context.state);
}

/**
 * Returns how the view's hero elements move (see {@link HeroMode}).
 * @param context - the view's context
 */
export function heroMode(context: ViewContext): HeroMode {
  if (!context.isLive) return "still";
  return context.arrived ? "play" : "end";
}

/**
 * Returns the heroes' API when the game has them on and they are here; `null` otherwise (the view then
 * draws its screen without heroes).
 * @param context - the view's context
 */
export function heroesApi(context: ViewContext): HeroesApi | null {
  return heroesOn(context) ? context.env.cast.get() : null;
}

/**
 * Returns the part of a stage's or panel's redraw key the heroes add: a switch of the setting or the
 * arrival of the heroes' code draws the view again.
 * @param env - the game's fixed parts (its cast)
 * @param state - the game
 */
export function heroesKey(env: PlayEnv, state: GameState): string {
  return `heroes:${heroesShown(state) ? "on" : "off"}:${env.cast.get() === null ? "waiting" : "ready"}`;
}
