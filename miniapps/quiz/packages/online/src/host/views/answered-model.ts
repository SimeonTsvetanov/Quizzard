// Who has answered the question on show (online SPEC B6, O3; screens H3, H3b): a row of the teams that play a phone,
// each lit once its team answered — never what it wrote. Pure; drawn by answered.ts, read by face.ts.
import type { GameState } from "@simeonts/quizzard-quiz-player/kit";
import { onlineOf } from "../game/model.ts";

/** A team in the row. */
export interface AnsweredTeam {
  readonly id: string;
  readonly name: string;
  readonly hero: string;
  readonly colour: number;
  readonly isAnswered: boolean;
}

/** The row: its teams, how many answered, and whether all did. */
export interface AnsweredModel {
  readonly q: string;
  readonly teams: readonly AnsweredTeam[];
  readonly answered: number;
  readonly isAll: boolean;
}

/**
 * Returns the row of an online game whose phones answer a question (open, or closing until the room froze it); `null`
 * otherwise. Only teams with a phone are in it: a team without one cannot answer.
 * @param state - the game
 */
export function answeredModel(state: GameState): AnsweredModel | null {
  const online = onlineOf(state);
  const open = online?.open;
  if (online === undefined || open === undefined || (online.phase !== "open" && online.phase !== "locking")) return null;
  const teams = state.teams.filter((team) => Object.hasOwn(online.seats, team.id)).map((team): AnsweredTeam => ({ id: team.id, name: team.name, hero: team.hero, colour: team.colour, isAnswered: open.answered.includes(team.id) }));
  const answered = teams.filter((team) => team.isAnswered).length;
  return { q: open.q, teams, answered, isAll: teams.length > 0 && answered === teams.length };
}
