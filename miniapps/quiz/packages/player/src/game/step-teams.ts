// The reducer's moves of the teams and their points (game/step.ts maps them): a name, a team added or removed, a round's
// points, bonus points and the winner named after a tie. Pure, like the rest of the reducer.
import { MAX_TEAMS, MIN_TEAMS, cut } from "@simeonts/quizzard-quiz-core/play";
import { isHeroId } from "../mascots.ts";
import { drawHero, nextColour } from "./cast.ts";
import { withoutTeamMarks } from "./shootout-step.ts";
import { cleanScore, roundIds } from "./scores.ts";
import { TEAM_NAME_MAX, type GameAction, type GameState } from "./state.ts";

/** A team's points without one team's. */
function without(record: Readonly<Record<string, number>>, key: string): Readonly<Record<string, number>> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
}

/** Whether the game has a team of this id. */
function hasTeam(state: GameState, teamId: string): boolean {
  return state.teams.some((team) => team.id === teamId);
}

/** Renames a team; the name is cut to its longest. */
export const setTeamName = (state: GameState, { teamId, name }: Extract<GameAction, { type: "setTeamName" }>): GameState => {
  const cleaned = cut(name, TEAM_NAME_MAX);
  const team = state.teams.find((candidate) => candidate.id === teamId);
  if (!team || team.name === cleaned) return state;
  return { ...state, teams: state.teams.map((candidate) => (candidate === team ? { ...team, name: cleaned } : candidate)) };
};

/** Adds a team with the next free number, its hero and colour; never a thirteenth. */
export const addTeam = (state: GameState, { name, hero }: Extract<GameAction, { type: "addTeam" }>): GameState => {
  if (state.teams.length >= MAX_TEAMS) return state;
  let number = state.nextTeam;
  while (hasTeam(state, `t${String(number)}`)) number += 1;
  const team = { id: `t${String(number)}`, name: cut(name, TEAM_NAME_MAX), hero: isHeroId(hero) ? hero : drawHero(state.teams, () => 0), colour: nextColour(state.teams) };
  return { ...state, teams: [...state.teams, team], nextTeam: number + 1 };
};

/** Removes a team with its points and marks; never the last one. */
export const removeTeam = (state: GameState, { teamId }: Extract<GameAction, { type: "removeTeam" }>): GameState => {
  if (state.teams.length <= MIN_TEAMS || !hasTeam(state, teamId)) return state;
  const scores = Object.fromEntries(Object.entries(state.scores).map(([roundId, round]) => [roundId, without(round, teamId)]));
  return withoutTeamMarks({ ...state, teams: state.teams.filter((team) => team.id !== teamId), scores, bonus: without(state.bonus, teamId), winner: state.winner === teamId ? null : state.winner }, teamId);
};

/** A team's points in a round. */
export const setScore = (state: GameState, { roundId, teamId, value }: Extract<GameAction, { type: "setScore" }>): GameState => {
  const cleaned = cleanScore(value);
  if (!hasTeam(state, teamId) || !roundIds(state).includes(roundId) || (state.scores[roundId]?.[teamId] ?? 0) === cleaned) return state;
  return { ...state, scores: { ...state.scores, [roundId]: { ...state.scores[roundId], [teamId]: cleaned } } };
};

/** Adds to or takes from a team's bonus points. */
export const addBonus = (state: GameState, { teamId, by }: Extract<GameAction, { type: "addBonus" }>): GameState => {
  const now = state.bonus[teamId] ?? 0;
  const cleaned = cleanScore(now + (Number.isFinite(by) ? by : 0));
  if (!hasTeam(state, teamId) || cleaned === now) return state;
  return { ...state, bonus: { ...state.bonus, [teamId]: cleaned } };
};

/** Names the winner after a tie, or takes the name back (`null`). */
export const pickWinner = (state: GameState, { teamId }: Extract<GameAction, { type: "pickWinner" }>): GameState => {
  if (teamId === state.winner || (teamId !== null && !hasTeam(state, teamId))) return state;
  return { ...state, winner: teamId };
};
