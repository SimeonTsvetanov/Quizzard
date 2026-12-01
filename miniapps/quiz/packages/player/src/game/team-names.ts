// A team's default name with the heroes on (DECISIONS 2026-11-30): its hero's name, numbered when another team
// has it already — "B1", "B1 (2)", "B1 (3)" … the lowest free number, so removing a team never renames others.
// A name the host never typed follows the hero: such a name is told by its form alone (no flag in the state),
// which survives a save, a reload and a change of language, as hero names are the same in every language.
// With the heroes off a default name is "Team N" (H-15, DECISIONS 2026-12-01), told by its form in the stage's language.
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

/** The words of a default team name when none are given: the player's English "Team {{n}}". */
export const TEAM_NAME_WORDS = "Team {{n}}";

/**
 * Returns a default team name: `words` with its `{{n}}` replaced by the number ("Team 3", "Отбор 3").
 * @param words - the words of a default name, "Team {{n}}"
 * @param number - the team's number
 */
export function numberedName(words: string, number: number): string {
  return words.replace("{{n}}", String(number));
}

/**
 * Tells whether a team's name is a default one of `words` ("Team 7" for "Team {{n}}"), not one the host typed. Told by
 * the form alone, like {@link isHeroName}: a host who types "Team 2" gets the default's behaviour, which is harmless.
 * @param name - the team's name
 * @param words - the words of a default name, "Team {{n}}"
 */
export function isNumberedName(name: string, words: string): boolean {
  const number = /\d+/.exec(name)?.[0];
  return number !== undefined && !number.startsWith("0") && numberedName(words, Number(number)) === name;
}

/**
 * Returns the default name team `index` gets back when the heroes go off: its own number ("Team 3" for the third) when
 * no other team has that name, else the lowest free number from 1.
 * @param words - the words of a default name, "Team {{n}}"
 * @param index - the team's place (0 = first)
 * @param names - the names of the game's other teams
 */
export function freeNumberedName(words: string, index: number, names: readonly string[]): string {
  const taken = new Set(names);
  const own = numberedName(words, index + 1);
  if (!taken.has(own)) return own;
  let number = 1;
  while (taken.has(numberedName(words, number))) number += 1;
  return numberedName(words, number);
}
