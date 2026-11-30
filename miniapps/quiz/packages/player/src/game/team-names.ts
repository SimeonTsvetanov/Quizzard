// A team's default name with the heroes on (DECISIONS 2026-11-30): its hero's name, numbered when another team
// has it already — "B1", "B1 (2)", "B1 (3)" … the lowest free number, so removing a team never renames others.
// A name the host never typed follows the hero: such a name is told by its form alone (no flag in the state),
// which survives a save, a reload and a change of language, as hero names are the same in every language.
import { type HeroId, mascotOf } from "../mascots.ts";

/** The number of a default name past the first: " (2)", " (3)" … */
const NUMBERED = /^ \(([2-9]|[1-9]\d+)\)$/;

/**
 * Returns a hero's default team name that none of `names` is: its name, else its name with the lowest free number
 * from 2.
 * @param hero - the team's hero
 * @param names - the names of the game's other teams
 */
export function heroTeamName(hero: HeroId, names: readonly string[]): string {
  const base = mascotOf(hero).name;
  const taken = new Set(names);
  if (!taken.has(base)) return base;
  let number = 2;
  while (taken.has(`${base} (${String(number)})`)) number += 1;
  return `${base} (${String(number)})`;
}

/**
 * Tells whether a team's name is one its hero gave it ("B1", "B1 (3)"), not one the host typed.
 * @param name - the team's name
 * @param hero - the team's hero
 */
export function isHeroName(name: string, hero: HeroId): boolean {
  const base = mascotOf(hero).name;
  return name === base || (name.startsWith(base) && NUMBERED.test(name.slice(base.length)));
}
