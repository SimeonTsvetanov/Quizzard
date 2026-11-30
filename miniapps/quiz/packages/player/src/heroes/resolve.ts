// The hero and colour a view draws for a team (heroes PLAN §2). A state from an older host build or a
// hand-made one may carry teams without them, or with values this build does not know: such a team is
// drawn by its place in the list instead, so a figure is always there and nothing throws.
import { HERO_IDS, TEAM_COLOUR_COUNT, isHeroId, isTeamColour } from "../game/cast.ts";
import type { HeroId } from "../hero-types.ts";

/** What a view needs to draw a team's hero. */
export interface TeamHero {
  readonly hero: HeroId;
  /** 0–11: an index into the catalogue's team colours. */
  readonly colour: number;
}

/** `index` as a whole number 0 … size − 1, whatever number it is. */
function wrap(index: number, size: number): number {
  const whole = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ((whole % size) + size) % size;
}

/**
 * Returns the hero and colour to draw for a team: its own when they are valid, else those of its place
 * (team i → `HERO_IDS[i % 7]`, colour `i % 12`), each part on its own.
 * @param team - the team as it came; its `hero` and `colour` may be missing or anything
 * @param index - the team's place in the game's list of teams (0 = first)
 */
export function heroOf(team: { readonly hero?: unknown; readonly colour?: unknown }, index: number): TeamHero {
  // wrap() keeps the index inside the seven heroes; the wizard only satisfies the type.
  const hero = isHeroId(team.hero) ? team.hero : (HERO_IDS[wrap(index, HERO_IDS.length)] ?? "wizard");
  const colour = isTeamColour(team.colour) ? team.colour : wrap(index, TEAM_COLOUR_COUNT);
  return { hero, colour };
}
