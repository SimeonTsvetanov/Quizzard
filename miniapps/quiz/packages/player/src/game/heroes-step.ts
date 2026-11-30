// The reducer's two hero moves (heroes PLAN §2): a team's hero (its default name follows it), and the switch
// "Heroes on stage". Pure, like the rest of game/step.ts, whose HANDLERS map them; kept here because step.ts has
// no room left.
import { isHeroId } from "../mascots.ts";
import type { GameAction, GameState } from "./state.ts";
import { heroTeamName, isHeroName } from "./team-names.ts";

/**
 * Gives a team another hero; an unknown team, an unknown hero or the hero it has already → the same state. A name
 * the team's old hero gave it (never typed) becomes the new hero's ("B2" → "Resident"); a typed name stays.
 * @param state - the game; never changed
 * @param action - the team and the id of its new hero
 */
export function setHero(state: GameState, { teamId, hero }: Extract<GameAction, { type: "setHero" }>): GameState {
  const team = state.teams.find((candidate) => candidate.id === teamId);
  if (!team || !isHeroId(hero) || team.hero === hero) return state;
  const others = state.teams.flatMap((candidate) => (candidate === team ? [] : [candidate.name]));
  const name = isHeroName(team.name, team.hero) ? heroTeamName(hero, others) : team.name;
  return { ...state, teams: state.teams.map((candidate) => (candidate === team ? { ...team, hero, name } : candidate)) };
}

/**
 * Switches the heroes on or off. On leaves `heroes` out of the state (left out = on); off is saved as `false`.
 * @param state - the game; never changed
 * @param action - `value`: on or off; anything but a boolean → the same state
 */
export function setHeroes(state: GameState, action: Extract<GameAction, { type: "setHeroes" }>): GameState {
  // The audience's window sends actions too, and the channel checks only their type: no boolean, no change.
  const value: unknown = action.value;
  if (typeof value !== "boolean" || (state.heroes !== false) === value) return state;
  if (!value) return { ...state, heroes: false };
  // A fresh copy, so taking the key out of it leaves the given state as it was.
  const on: { -readonly [K in keyof GameState]: GameState[K] } = { ...state };
  delete on.heroes;
  return on;
}
