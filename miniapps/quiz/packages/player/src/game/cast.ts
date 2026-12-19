// Who plays whom (heroes PLAN §2, DECISIONS 2026-11-30): every team has a hero and a team colour. A new team gets
// a hero drawn at random — the first teams one of each family (one banana at most), then the other bananas, then
// repeats, fewest uses first — and the lowest colour nobody has. The draw takes its random numbers from the
// caller (the host's window), so the moves that carry its result stay plain data and the reducer stays pure.
// Used by the reducer, create.ts, save.ts and views/teams.ts ("Add team").
import { HERO_IDS, type HeroFamily, type HeroId, isHeroId, mascotOf } from "../mascots.ts";
import type { Team } from "./state.ts";

/** A source of random numbers in [0, 1): `Math.random` in the host's window, a fixed one in tests. */
export type Random = () => number;

/** How many team colours there are (one per team of a game: a quiz has at most 13 teams). */
export const TEAM_COLOUR_COUNT = 13;

/** A team as it may come from storage or an older build: its hero and colour may be missing or wrong. */
export interface TeamDraft {
  readonly id: string;
  readonly name: string;
  readonly hero?: string;
  readonly colour?: number;
}

/**
 * Tells whether a value is a team colour: a whole number 0–12.
 * @param value - anything
 */
export function isTeamColour(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < TEAM_COLOUR_COUNT;
}

/** What a view needs to draw a team's hero. */
export interface TeamHero {
  readonly hero: HeroId;
  /** 0–12: an index into the heroes' team colours. */
  readonly colour: number;
}

/** `index` as a whole number 0 … size − 1, whatever number it is. */
function wrap(index: number, size: number): number {
  const whole = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ((whole % size) + size) % size;
}

/**
 * Returns the hero and colour to draw for a team: its own when they are valid, else those of its place
 * (team i → `HERO_IDS[i % HERO_IDS.length]`, colour `i % TEAM_COLOUR_COUNT`), each part on its own. A state from an older host build or a
 * hand-made one may carry teams without them, or with values this build does not know: such a team is drawn
 * by its place, so a figure is always there and nothing throws. Used by the heroes' scenes and by the views'
 * small heads (views/heroes.ts), so it lives on the main side.
 * @param team - the team as it came; its `hero` and `colour` may be missing or anything
 * @param index - the team's place in the game's list of teams (0 = first)
 */
export function heroOf(team: { readonly hero?: unknown; readonly colour?: unknown }, index: number): TeamHero {
  // wrap() keeps the index inside the heroes; the wizard only satisfies the type.
  const hero = isHeroId(team.hero) ? team.hero : (HERO_IDS[wrap(index, HERO_IDS.length)] ?? "wizard");
  const colour = isTeamColour(team.colour) ? team.colour : wrap(index, TEAM_COLOUR_COUNT);
  return { hero, colour };
}

/** The option the fewest teams have; ties go to the first in `options`' order. */
function leastUsed<T>(options: readonly T[], taken: readonly T[]): T {
  const uses = (option: T): number => taken.filter((one) => one === option).length;
  // Safe: both callers pass a non-empty list (the heroes, thirteen colours).
  return options.reduce((best, option) => (uses(option) < uses(best) ? option : best), options[0] as T);
}

const COLOURS: readonly number[] = Array.from({ length: TEAM_COLOUR_COUNT }, (_, index) => index);

/** One of `options`, picked with `random` (a number out of range, or not a number, still picks one). */
function pick<T>(options: readonly T[], random: Random): T {
  const drawn = random();
  const at = Number.isFinite(drawn) ? Math.min(options.length - 1, Math.max(0, Math.floor(drawn * options.length))) : 0;
  // Safe: callers pass a non-empty list.
  return options[at] as T;
}

/** The options with the fewest uses (`options` is not empty). */
function fewest<T>(options: readonly T[], uses: (option: T) => number): readonly T[] {
  const least = Math.min(...options.map(uses));
  return options.filter((option) => uses(option) === least);
}

/** The heroes with the fewest uses, and among them those whose family has the fewest uses. */
function fewestUsed(taken: readonly HeroId[]): readonly HeroId[] {
  const familyOf = (hero: HeroId): HeroFamily => mascotOf(hero).family;
  const heroes = fewest(HERO_IDS, (hero) => taken.filter((one) => one === hero).length);
  return fewest(heroes, (hero) => taken.filter((one) => familyOf(one) === familyOf(hero)).length);
}

/**
 * Draws the hero a new team gets: one whose family no team has yet (so the first eight teams are eight families,
 * one banana at most), then a hero nobody has (the other bananas), then — past ten teams — one of the fewest
 * used. Among the candidates a family is drawn first, then one of its heroes, so the bananas are not three times
 * as likely as the rest.
 * @param teams - the game's teams so far
 * @param random - random numbers in [0, 1); `() => 0` gives the first candidate in catalogue order
 */
export function drawHero(teams: readonly Pick<Team, "hero">[], random: Random): HeroId {
  const candidates = fewestUsed(teams.map((team) => team.hero));
  const families = [...new Set(candidates.map((hero) => mascotOf(hero).family))];
  const family = pick(families, random);
  return pick(candidates.filter((hero) => mascotOf(hero).family === family), random);
}

/**
 * Returns the colour a new team gets: the lowest one nobody has (with 13 teams taken, the least-used one).
 * @param teams - the game's teams so far
 */
export function nextColour(teams: readonly Pick<Team, "colour">[]): number {
  return leastUsed(COLOURS, teams.map((team) => team.colour));
}

/** The hero and colour each draft may keep: a known hero, and a colour in range that no earlier team holds. */
function keptParts(teams: readonly TeamDraft[]): readonly { hero?: HeroId; colour?: number }[] {
  const held = new Set<number>();
  return teams.map(({ hero, colour }) => {
    const keepsColour = isTeamColour(colour) && !held.has(colour);
    if (keepsColour) held.add(colour);
    return { ...(isHeroId(hero) ? { hero } : {}), ...(keepsColour ? { colour } : {}) };
  });
}

/**
 * Gives every team a hero and a distinct colour: kept where already valid, else filled in team order — the
 * hero the fewest teams have (ties in catalogue order, no randomness: a reload gives the same) and the colour of
 * {@link nextColour} — so a game saved before heroes existed gets team i → `HERO_IDS[i % HERO_IDS.length]`, colour i. A colour
 * that an earlier team already holds is given anew.
 * @param teams - the teams in their order (at most 13 for distinct colours)
 * @returns new team objects; the input is not changed
 */
export function castTeams(teams: readonly TeamDraft[]): readonly Team[] {
  const kept = keptParts(teams);
  // What is kept counts as taken before any gap is filled, so a fill never copies a kept pair.
  const heroes = kept.flatMap((part) => (part.hero === undefined ? [] : [part.hero]));
  const colours = kept.flatMap((part) => (part.colour === undefined ? [] : [part.colour]));
  return teams.map((team, index) => {
    const part = kept[index];
    const hero = part?.hero ?? leastUsed(HERO_IDS, heroes);
    const colour = part?.colour ?? leastUsed(COLOURS, colours);
    if (part?.hero === undefined) heroes.push(hero);
    if (part?.colour === undefined) colours.push(colour);
    return { id: team.id, name: team.name, hero, colour };
  });
}
