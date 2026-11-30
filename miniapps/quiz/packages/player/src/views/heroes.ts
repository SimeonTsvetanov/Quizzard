// The views' way to their heroes (heroes PLAN §3.1–3.2): whether a game has them on, how a hero element
// moves where it is drawn, the API when it is here, and the small reactions to a change of the same screen.
// Thin on purpose: with the heroes off or not loaded every call says so (null, "off") and the views draw
// today's screens untouched.
import type { GameState } from "../game/state.ts";
import type { HeroesApi } from "../hero-types.ts";
import type { PlayEnv, ViewContext } from "./context.ts";

/**
 * How a view's hero elements move: `play` = the screen's scene once (the live stage arrived from another
 * screen); `end` = the end state, idle loops only (a first draw, a redraw of the same screen); `still` = no
 * animation at all (previews and the host panel).
 */
export type HeroMode = "play" | "end" | "still";

/** What one team's hero reacts to: a short animation on that hero, never a scene (PLAN §3.1). */
export type HeroReactionKind = "added" | "hero" | "renamed" | "tiePoint" | "winner";

/** One reaction of one team's hero. */
export interface HeroReaction {
  readonly kind: HeroReactionKind;
  readonly teamId: string;
}

/**
 * Returns whether a game shows heroes (left out = on, like the sound's setting is kept).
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

/** The teams of `state` that `before` had too, with their earlier selves. */
function stayingTeams(before: GameState, state: GameState): { readonly now: GameState["teams"][number]; readonly was: GameState["teams"][number] | undefined }[] {
  const earlier = new Map(before.teams.map((team) => [team.id, team]));
  return state.teams.map((now) => ({ now, was: earlier.get(now.id) }));
}

/**
 * Returns what the heroes react to between two games on the same screen: a team added, a team's hero (or
 * colour) changed, a team renamed, a tiebreak point added, a winner picked. Pure; `before === null`
 * (a first draw) reacts to nothing.
 * @param before - the game the view showed last
 * @param state - the game it shows now
 */
export function reactions(before: GameState | null, state: GameState): readonly HeroReaction[] {
  if (before === null || before === state) return [];
  const found: HeroReaction[] = [];
  for (const { now, was } of stayingTeams(before, state)) {
    if (was === undefined) {
      found.push({ kind: "added", teamId: now.id });
      continue;
    }
    if (was.hero !== now.hero || was.colour !== now.colour) found.push({ kind: "hero", teamId: now.id });
    if (was.name !== now.name) found.push({ kind: "renamed", teamId: now.id });
    if ((state.bonus[now.id] ?? 0) > (before.bonus[now.id] ?? 0)) found.push({ kind: "tiePoint", teamId: now.id });
  }
  if (state.winner !== null && state.winner !== before.winner) found.push({ kind: "winner", teamId: state.winner });
  return found;
}
