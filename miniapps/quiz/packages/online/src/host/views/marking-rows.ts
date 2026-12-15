// The rows of the marking view as data (online SPEC O6, B6; screens H5a, H5b): each different answer once with the teams
// that gave it — grouped by online-core's `groupAnswers`, the one folding rule — and its state from the quiz core's own
// judgement, as a game alone judges it: a tapped answer and an empty one are the machine's, a perfect match is proposed
// right, any other written answer waits for the host. Pure; marking-model.ts puts the view together from them.
import { type AnswerGroup, type PhoneQuestion, groupAnswers } from "@simeonts/quizzard-quiz-online-core";
import { type Given, type Judgement, type Question, judge, judgeItems } from "@simeonts/quizzard-quiz-player/kit";
import type { ResultLabels } from "../game/results.ts";

/** A team the question was asked of. */
export interface MarkingTeam {
  readonly id: string;
  readonly name: string;
  readonly hero: string;
  /** Its colour among the heroes' twelve. */
  readonly colour: number;
}

/**
 * A row's state: marked right or wrong (by the host, or fixed by the app), proposed right by the app (a perfect match:
 * one tap confirms it), or open. The core never proposes "wrong" (`judge`), so there is no such proposal.
 */
export type RowState = "right" | "wrong" | "proposed-right" | "open";

/** One row: a different answer and the teams that gave it, or the teams that gave none. */
export interface MarkingRow {
  /** Stable while the answers stay as frozen: the row is kept, not drawn again, when a mark changes. */
  readonly key: string;
  /** What the host's tap marks: these teams (a list's answer: each in its own place). */
  readonly group: AnswerGroup;
  /** The answer as the first team gave it; "" for the teams that gave none. */
  readonly text: string;
  readonly teams: readonly MarkingTeam[];
  readonly state: RowState;
  /** The app's mark (a tapped answer, nothing given): shown, never tapped. */
  readonly isFixed: boolean;
}

/** What judging and grouping need of a question and the teams' sheets for it. */
export interface RowsInput {
  readonly question: Question;
  /** The answers asked for: 1, or a Golden pyramid's n. */
  readonly asks: number;
  /** The quiz's language: a typed number is read in it. */
  readonly lang: string;
  readonly labels: ResultLabels;
  /** The options as the phones showed them (ids → texts), for a choice. */
  readonly options?: PhoneQuestion["options"];
  readonly teams: readonly MarkingTeam[];
  /** Each team's frozen answer; missing or `null` = none. */
  readonly answers: Readonly<Record<string, Given | null>>;
  /** Each team's own mark of an answer given alone. */
  readonly marks: Readonly<Record<string, boolean>>;
  /** Each team's own marks of a list's answers, by place. */
  readonly itemMarks: Readonly<Record<string, readonly (boolean | null)[]>>;
}

const GIVEN_TYPES: ReadonlySet<string> = new Set<Given["type"]>(["choice", "trueFalse", "open", "number", "digit", "list"]);

/** A record's own value: a team id such as "constructor" never reads an inherited one. */
function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

/** The answer as the room shows it: the options' texts, True or False, the digit, the text typed. */
function givenText(given: Given, input: RowsInput): string {
  switch (given.type) {
    case "choice":
      return given.picked.map((id) => input.options?.find((option) => option.id === id)?.text ?? id).join(" · ");
    case "trueFalse":
      return given.value ? input.labels.trueText : input.labels.falseText;
    case "digit":
      return String(given.digit);
    case "open":
    case "number":
      return given.text.trim();
    case "list":
      return given.items.join(" · ");
  }
}

/** The row's state from the teams' own marks (all the same, or none yet), else the app's judgement. */
function stateOf(owns: readonly (boolean | null | undefined)[], judgement: Judgement): { state: RowState; isFixed: boolean } {
  if (judgement.fixed) return { state: judgement.mark, isFixed: true };
  if (owns.every((mark) => mark === true)) return { state: "right", isFixed: false };
  if (owns.every((mark) => mark === false)) return { state: "wrong", isFixed: false };
  const isUnmarked = owns.every((mark) => typeof mark !== "boolean");
  return { state: isUnmarked && judgement.proposed === "right" ? "proposed-right" : "open", isFixed: false };
}

/** One row of a group. */
function rowOf(group: AnswerGroup, input: RowsInput, byId: ReadonlyMap<string, MarkingTeam>): MarkingRow {
  const ids = group.kind === "item" ? group.members.map((member) => member.team) : group.teams;
  const teams = ids.flatMap((id) => byId.get(id) ?? []);
  const first = ids[0] ?? "";
  switch (group.kind) {
    case "none":
      return { key: "none", group, text: "", teams, state: "wrong", isFixed: true };
    case "given": {
      const judgement = judge(input.question, group.given, { lang: input.lang });
      const owns = group.teams.map((id) => own(input.marks, id));
      return { key: `given:${first}`, group, text: givenText(group.given, input), teams, ...stateOf(owns, judgement) };
    }
    case "item": {
      const slot = group.members[0]?.slot ?? 0;
      const judgement = judgeItems(input.question, own(input.answers, first) ?? undefined, input.asks)[slot] ?? { fixed: true, mark: "wrong" };
      const owns = group.members.map((member) => own(input.itemMarks, member.team)?.[member.slot]);
      return { key: `item:${first}:${String(slot)}`, group, text: group.text, teams, ...stateOf(owns, judgement) };
    }
  }
}

/**
 * Returns the rows of one question: each different answer once with its teams (the most teams first), then the teams
 * that gave none — a row that is never tapped: no answer is a wrong answer.
 * @param input - the question, its rules and the teams' sheets for it
 * @returns every team in the "none" row for a question whose answer type no phone answers
 */
export function markingRows(input: RowsInput): readonly MarkingRow[] {
  const type = input.question.answer.type;
  const answers = input.teams.map((team) => ({ team: team.id, given: own(input.answers, team.id) ?? null }));
  const byId = new Map(input.teams.map((team) => [team.id, team]));
  if (!GIVEN_TYPES.has(type)) return [rowOf({ kind: "none", teams: answers.map((answer) => answer.team) }, input, byId)];
  // Because GIVEN_TYPES has just said the answer type is one of Given's.
  const groups = groupAnswers({ type: type as Given["type"], asks: input.asks }, answers);
  return groups.map((group) => rowOf(group, input, byId));
}

/**
 * Whether a row still waits for the host's tap: open, or proposed by the app (one tap confirms it).
 * @param row - a row
 */
export function isWaiting(row: MarkingRow): boolean {
  return !row.isFixed && (row.state === "open" || row.state === "proposed-right");
}
