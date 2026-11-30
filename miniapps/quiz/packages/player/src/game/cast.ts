// Who plays whom (heroes PLAN §2): every team has a hero and a team colour. A new team gets the hero the
// fewest teams have (ties in catalogue order) and the lowest colour nobody has, so teams 1–7 get the
// prototype's pairs and teams 8–12 repeat heroes in new colours. Pure data, used by the reducer and save.ts.
import type { HeroId } from "../hero-types.ts";
import type { Team } from "./state.ts";

/** The seven heroes in catalogue order: the order new teams get them in. */
export const HERO_IDS: readonly HeroId[] = ["wizard", "banana-nerd", "banana-grump", "banana-goof", "alien", "duck", "unicorn"];

/** How many team colours there are (one per team of a game: a quiz has at most 12 teams). */
export const TEAM_COLOUR_COUNT = 12;

/** A team as it may come from storage or an older build: its hero and colour may be missing or wrong. */
export interface TeamDraft {
  readonly id: string;
  readonly name: string;
  readonly hero?: string;
  readonly colour?: number;
}

/**
 * Tells whether a value is the id of one of the seven heroes.
 * @param value - anything
 */
export function isHeroId(value: unknown): value is HeroId {
  return typeof value === "string" && (HERO_IDS as readonly string[]).includes(value);
}

/**
 * Tells whether a value is a team colour: a whole number 0–11.
 * @param value - anything
 */
export function isTeamColour(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < TEAM_COLOUR_COUNT;
}

/** What a view needs to draw a team's hero. */
export interface TeamHero {
  readonly hero: HeroId;
  /** 0–11: an index into the heroes' team colours. */
  readonly colour: number;
}

/** `index` as a whole number 0 … size − 1, whatever number it is. */
function wrap(index: number, size: number): number {
  const whole = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ((whole % size) + size) % size;
}

/**
 * Returns the hero and colour to draw for a team: its own when they are valid, else those of its place
 * (team i → `HERO_IDS[i % 7]`, colour `i % 12`), each part on its own. A state from an older host build or a
 * hand-made one may carry teams without them, or with values this build does not know: such a team is drawn
 * by its place, so a figure is always there and nothing throws. Used by the heroes' scenes and by the views'
 * small heads (views/heroes.ts), so it lives on the main side.
 * @param team - the team as it came; its `hero` and `colour` may be missing or anything
 * @param index - the team's place in the game's list of teams (0 = first)
 */
export function heroOf(team: { readonly hero?: unknown; readonly colour?: unknown }, index: number): TeamHero {
  // wrap() keeps the index inside the seven heroes; the wizard only satisfies the type.
  const hero = isHeroId(team.hero) ? team.hero : (HERO_IDS[wrap(index, HERO_IDS.length)] ?? "wizard");
  const colour = isTeamColour(team.colour) ? team.colour : wrap(index, TEAM_COLOUR_COUNT);
  return { hero, colour };
}

/** The option the fewest teams have; ties go to the first in `options`' order. */
function leastUsed<T>(options: readonly T[], taken: readonly T[]): T {
  const uses = (option: T): number => taken.filter((one) => one === option).length;
  // Safe: both callers pass a non-empty list (seven heroes, twelve colours).
  return options.reduce((best, option) => (uses(option) < uses(best) ? option : best), options[0] as T);
}

const COLOURS: readonly number[] = Array.from({ length: TEAM_COLOUR_COUNT }, (_, index) => index);

/**
 * Returns the hero a new team gets: the one the fewest teams have, ties in catalogue order.
 * @param teams - the game's teams so far
 */
export function nextHero(teams: readonly Pick<Team, "hero">[]): HeroId {
  return leastUsed(HERO_IDS, teams.map((team) => team.hero));
}

/**
 * Returns the colour a new team gets: the lowest one nobody has (with 12 teams taken, the least-used one).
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
 * Gives every team a hero and a distinct colour: kept where already valid, else filled in team order by
 * the rule of {@link nextHero} and {@link nextColour} — so a game saved before heroes existed gets team
 * i → `HERO_IDS[i % 7]`, colour i. A colour that an earlier team already holds is given anew.
 * @param teams - the teams in their order (at most 12 for distinct colours)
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
