// The marking view's model read from the online game (online SPEC O6, B6; ARCHITECTURE §6 steps 7–9; screens H4a,
// H5a–H5c): on the reveal of a question the phones answered — or on its round's score screen while it has an answer to
// mark (game/marking.ts `revealedQuestion`) —, the teams it was asked of — those whose answer the room
// froze, less a team whose round the host keeps by hand — with their sheets for it, the round's questions marked so far,
// the last mark for Undo, and each team's points for the question once the host has marked all there was to mark. A
// question whose answers were all tapped keeps its rows: there was nothing to mark. Pure; drawn by marking-stage.ts,
// read by face.ts.
import { type GameState, type SoloQuiz, answersOf } from "@simeonts/quizzard-quiz-player/kit";
import { type MarkRules, revealedQuestion, unmarkedOn } from "../game/marking.ts";
import { type Kinds, type Online, onlineOf, sheetOf } from "../game/model.ts";
import { questionPoints } from "../game/points.ts";
import type { ResultLabels } from "../game/results.ts";
import { type MarkingInput, type MarkingModel, type MarkingTeam, markingModel } from "./marking-model.ts";

/** What the model is read with: the quiz, the words of the right answer, the screen kinds. */
export interface MarkingRules {
  readonly quiz: SoloQuiz;
  readonly labels: ResultLabels;
  /** Left out = the player's own. */
  readonly kinds?: Kinds | undefined;
}

/** Whether a team is marked from its answer to `q`: it was asked (its answer is final) and its round is not by hand. */
function isMarkedFrom(online: Online, teamId: string, q: string, roundId: string): boolean {
  const sheet = sheetOf(online, teamId);
  return sheet.locked?.includes(q) === true && sheet.byHand?.includes(roundId) !== true;
}

/** The teams marked from their answers to `q`, in the game's order. */
function askedTeams(state: GameState, online: Online, q: string, roundId: string): readonly MarkingTeam[] {
  return state.teams.filter((team) => isMarkedFrom(online, team.id, q, roundId)).map((team) => ({ id: team.id, name: team.name, hero: team.hero, colour: team.colour }));
}

/** A record's own value, by a team's id. */
function own<T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
  return record !== undefined && Object.hasOwn(record, key) ? record[key] : undefined;
}

/** Each team's answer, own mark and own list marks of the question. */
function sheetsFor(online: Online, teams: readonly MarkingTeam[], q: string): Pick<MarkingInput, "answers" | "marks" | "itemMarks"> {
  const answers: Record<string, MarkingInput["answers"][string]> = {};
  const marks: Record<string, boolean> = {};
  const itemMarks: Record<string, readonly (boolean | null)[]> = {};
  for (const team of teams) {
    const sheet = sheetOf(online, team.id);
    answers[team.id] = own(sheet.answers, q) ?? null;
    const mark = own(sheet.marks, q);
    if (mark !== undefined) marks[team.id] = mark;
    const items = own(sheet.itemMarks, q);
    if (items !== undefined) itemMarks[team.id] = items;
  }
  return { answers, marks, itemMarks };
}

/** Whether each question of the round was asked and has nothing left to mark, by place. */
function doneOf(state: GameState, online: Online, roundQuestions: readonly string[], rules: MarkRules): readonly boolean[] {
  return roundQuestions.map((id) => state.teams.some((team) => sheetOf(online, team.id).locked?.includes(id) === true) && unmarkedOn(state, id, rules).length === 0);
}

/**
 * Returns the marking of the reveal on show, or `null` where there is none: not an online game, not the reveal of a
 * question the phones answered, or no team it was asked of left to show (all kept by hand).
 * @param state - the game
 * @param rules - the quiz, the words of the right answer, the screen kinds
 * @param kicker - the line over the heading: the round, as the stage names it
 */
export function gameMarking(state: GameState, rules: MarkingRules, kicker: string): MarkingModel | null {
  const online = onlineOf(state);
  const game = { quiz: rules.quiz, kinds: rules.kinds };
  const q = revealedQuestion(state, game);
  const placed = q === undefined ? undefined : rules.quiz.questions.get(q);
  if (online === undefined || q === undefined || placed === undefined) return null;
  const { round } = placed;
  const teams = askedTeams(state, online, q, round.id);
  if (teams.length === 0) return null;
  const ids = round.questions.map((question) => question.id);
  const done = doneOf(state, online, ids, game);
  const last = online.undo !== undefined && online.lastMark?.q === q ? { text: online.lastMark.text, right: online.lastMark.right } : undefined;
  const input: MarkingInput = {
    question: placed.question, no: placed.index + 1, of: ids.length, asks: answersOf(placed, rules.quiz), lang: rules.quiz.rules.lang,
    labels: rules.labels, kicker, teams, done, last, ...sheetsFor(online, teams, q),
  };
  const model = markingModel(input);
  // The points once the host marked all there was. A question with no mark of the host's keeps its rows: all tapped, or
  // every written answer a perfect match the app ticked — which the host can still change there.
  if (model.left > 0 || model.rows.every((row) => row.isFixed || row.isMatch)) return model;
  return markingModel({ ...input, points: Object.fromEntries(teams.map((team) => [team.id, questionPoints(state, rules.quiz, team.id, q)])) });
}

/**
 * Returns what the stage's view of a reveal or a score screen depends on: the marking of question `q` while a team it was
 * asked of is marked from its answers; `null` = the player's own view.
 * @param state - the game
 * @param quiz - the quiz; left out (a view's `structure` before any view of the game was drawn) only an answer slide is
 * read
 */
export function markingKey(state: GameState, quiz?: SoloQuiz): string | null {
  const online = onlineOf(state);
  const q = revealedQuestion(state, { quiz });
  const roundId = state.screens[state.index]?.roundId ?? "";
  if (online === undefined || q === undefined) return null;
  return state.teams.some((team) => isMarkedFrom(online, team.id, q, roundId)) ? `online-mark:${q}` : null;
}
