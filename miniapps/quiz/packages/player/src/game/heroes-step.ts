// The reducer's two hero moves (heroes PLAN §2): a team's hero (its default name follows it), and the switch
// "Heroes" (H-15: the Teams screen's and the menu's "Heroes on stage" are one setting). Pure, like the rest of
// game/step.ts, whose HANDLERS map them; kept here because step.ts has no room left.
import { isHeroId } from "../mascots.ts";
import { PLAYER_SCREENS, TEAM_NAME_MAX, type GameAction, type GameState, type Team } from "./state.ts";
import { TEAM_NAME_WORDS, freeNumberedName, heroTeamName, isHeroName, isNumberedName } from "./team-names.ts";

/**
 * Gives a team another hero; an unknown team, an unknown hero, the hero it has already or a hero another team has
 * (Moni 2026-12-18: every team a hero of its own; the picker shows it taken) → the same state. A name the team's old
 * hero gave it (never typed) becomes the new hero's ("B2" → "Resident"); a typed name stays.
 * @param state - the game; never changed
 * @param action - the team and the id of its new hero
 */
export function setHero(state: GameState, { teamId, hero }: Extract<GameAction, { type: "setHero" }>): GameState {
  const team = state.teams.find((candidate) => candidate.id === teamId);
  if (!team || !isHeroId(hero) || team.hero === hero || isTakenBy(state.teams, team, hero)) return state;
  const others = state.teams.flatMap((candidate) => (candidate === team ? [] : [candidate.name]));
  const name = isHeroName(team.name, team.hero) ? heroTeamName(hero, others) : team.name;
  return { ...state, teams: state.teams.map((candidate) => (candidate === team ? { ...team, hero, name } : candidate)) };
}

/**
 * Whether another team than `team` has `hero`: the picker shows it taken and `setHero` refuses it. A game saved when
 * heroes could be shared keeps its pairs; a team of such a pair may still move to a free hero.
 * @param teams - the game's teams
 * @param team - the team that would take the hero
 * @param hero - the hero
 */
export function isTakenBy(teams: readonly Pick<Team, "hero">[], team: Pick<Team, "hero">, hero: string): boolean {
  return teams.some((other) => other !== team && other.hero === hero);
}

/** Whether the game has not started yet: the screen on show is the title or the Teams screen (H-15). */
export function isBeforeStart(state: GameState): boolean {
  const teams = state.screens.findIndex((screen) => screen.screen === PLAYER_SCREENS.teams);
  return state.index <= teams;
}

/**
 * The teams with the default names of the heroes on or off (H-15, DECISIONS 2026-12-01). On: a "Team N" name becomes
 * its hero's free name ("Team 2" → "Resident"). Off: a hero's default name becomes "Team N" — the team's own number
 * when free, else the lowest free one. A typed name stays either way, and every team keeps its hero and colour, so
 * switching on again brings the same cast and names back. Teams are renamed in order, each against the others' names.
 * @param teams - the game's teams
 * @param isOn - the heroes on (true) or off
 * @param words - the words of a default name, "Team {{n}}"
 */
export function heroNames(teams: readonly Team[], isOn: boolean, words: string): readonly Team[] {
  const names = teams.map((team) => team.name);
  teams.forEach((team, index) => {
    const others = names.filter((_name, at) => at !== index);
    if (isOn && isNumberedName(team.name, words)) names[index] = heroTeamName(team.hero, others);
    if (!isOn && isHeroName(team.name, team.hero)) names[index] = freeNumberedName(words, index, others);
  });
  return teams.map((team, index) => (names[index] === team.name ? team : { ...team, name: names[index] ?? team.name }));
}

/**
 * The words of a default name a move carries, when they can be trusted: a string with `{{n}}`, no longer than a team's
 * name may be (the audience's window sends moves too, and the channel checks only their type), so every "Team N" made of
 * them is within {@link TEAM_NAME_MAX} ("{{n}}" is longer than any team number); else the player's English words.
 * @param words - the move's `teamName`
 */
function defaultWords(words: unknown): string {
  return typeof words === "string" && words.includes("{{n}}") && words.length <= TEAM_NAME_MAX ? words : TEAM_NAME_WORDS;
}

/**
 * Switches the heroes on or off: on is saved as `true`, off leaves `heroes` out of the state (left out = off). Before the
 * game starts the default names follow ({@link heroNames}); in the middle of a game only the stage changes (H-15).
 * @param state - the game; never changed
 * @param action - `value`: on or off, anything but a boolean → the same state; `teamName`: the default name's words
 */
export function setHeroes(state: GameState, action: Extract<GameAction, { type: "setHeroes" }>): GameState {
  // The audience's window sends actions too, and the channel checks only their type: no boolean, no change.
  const value: unknown = action.value;
  if (typeof value !== "boolean" || (state.heroes === true) === value) return state;
  const teams = isBeforeStart(state) ? heroNames(state.teams, value, defaultWords(action.teamName)) : state.teams;
  if (value) return { ...state, teams, heroes: true };
  // A fresh copy, so taking the key out of it leaves the given state as it was.
  const off: { -readonly [K in keyof GameState]: GameState[K] } = { ...state, teams };
  delete off.heroes;
  return off;
}
