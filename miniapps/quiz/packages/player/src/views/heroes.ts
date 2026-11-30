// The views' way to their heroes (heroes PLAN §3.1–3.2): whether a game has them on, how a hero element
// moves where it is drawn, and the API when it is here. The reactions to a change of the same screen are the
// heroes' own (the teams list compares `before` itself; the tie's in H-09), so no main code carries them.
// Thin on purpose: with the heroes off or not loaded every call says so (null, "off") and the views draw
// today's screens untouched. The small heads of the lists (heroes PLAN §3.7) are made here from the heroes'
// own figure(): their look is the player's stylesheet's (styles/heads.css), so the heroes' bundle does not grow.
import { heroOf } from "../game/cast.ts";
import type { GameState } from "../game/state.ts";
import type { HeroesApi, HeroMode } from "../hero-types.ts";
import { h } from "../render/h.ts";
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

/**
 * Returns team `index`'s head to put before its name in a list (score entry, the board's rows, the scores
 * table, the break's standings): its hero, still, cropped to the head in a disc of its colour (styles/heads.css
 * `.qp-head`). `null` when the game has the heroes off, they are not here yet, or there is no such team.
 * @param env - the game's fixed parts (its cast)
 * @param state - the game
 * @param index - the team's place in `state.teams`
 */
export function heroHead(env: PlayEnv, state: GameState, index: number): HTMLElement | null {
  const api = heroesShown(state) ? env.cast.get() : null;
  const team = state.teams[index];
  if (api === null || team === undefined) return null;
  return h("span", { class: "qp-head" }, api.figure({ ...heroOf(team, index), mode: "still" }).element);
}

/** A head's hop: up and back down once, in 400 ms. */
const HOP: Keyframe[] = [{ transform: "none" }, { transform: "translateY(-8%)", offset: 0.35 }, { transform: "none" }];

/**
 * Makes a head hop once (its team's points went up on the live stage); nothing under reduced motion.
 * @param head - a head of {@link heroHead}, or `null` (no heroes)
 */
export function hopHead(head: HTMLElement | null): void {
  if (head === null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  head.animate(HOP, { duration: 400, easing: "ease-out" });
}
