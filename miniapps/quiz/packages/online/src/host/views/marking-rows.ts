// The rows of the marking view as data (online SPEC O6, B6; screens H5a, H5b): a row for every team's answer, one under
// the other in the teams' order (Moni 2026-12-17: the same answer of two teams is never folded into one row) — read by
// online-core's `groupAnswers`, a team at a time, so "no answer" and a list's answers are its one rule — and its state from
// the quiz core's own judgement, as a game alone judges it: a tapped answer and an empty one are the machine's, a perfect
// match is right from the start (the host may still change it), any other written answer waits for the host. Pure;
// marking-model.ts puts the view together from them.
import { type AnswerGroup, type PhoneQuestion, groupAnswers } from "@simeonts/quizzard-quiz-online-core";
import { type Given, type Judgement, type Question, judge, judgeItems } from "@simeonts/quizzard-quiz-player/kit";
import type { ResultLabels } from "../game/results.ts";

/** A team the question was asked of. */
export interface MarkingTeam {
  readonly id: string;
  readonly name: string;
  readonly hero: string;
  /** Its colour among the heroes' thirteen. */
  readonly colour: number;
}

/** A row's state: right or wrong (the host's mark, the app's fixed one, or the app's "right" for a perfect match), or open. */
export type RowState = "right" | "wrong" | "open";

/** One row: a team's answer (one answer of its list), or a team that gave none. */
export interface MarkingRow {
  /** Stable while the answers stay as frozen: the row is kept, not drawn again, when a mark changes. */
  readonly key: string;
  /** What the host's tap marks: the row's team (a list's answer in its own place). */
  readonly group: AnswerGroup;
  /** The answer as the team gave it; "" for a team that gave none. */
  readonly text: string;
  readonly teams: readonly MarkingTeam[];
  readonly state: RowState;
  /** The app's mark (a tapped answer, nothing given): shown, never tapped. */
  readonly isFixed: boolean;
  /** "Right" is the app's, for a perfect match the host has not marked: shown ticked, and a tap changes it. */
  readonly isMatch: boolean;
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
function stateOf(owns: readonly (boolean | null | undefined)[], judgement: Judgement): Pick<MarkingRow, "state" | "isFixed" | "isMatch"> {
  if (judgement.fixed) return { state: judgement.mark, isFixed: true, isMatch: false };
  if (owns.every((mark) => mark === true)) return { state: "right", isFixed: false, isMatch: false };
  if (owns.every((mark) => mark === false)) return { state: "wrong", isFixed: false, isMatch: false };
  const isMatch = owns.every((mark) => typeof mark !== "boolean") && judgement.proposed === "right";
  return { state: isMatch ? "right" : "open", isFixed: false, isMatch };
}

/** One row of a group. */
function rowOf(group: AnswerGroup, input: RowsInput, byId: ReadonlyMap<string, MarkingTeam>): MarkingRow {
  const ids = group.kind === "item" ? group.members.map((member) => member.team) : group.teams;
  const teams = ids.flatMap((id) => byId.get(id) ?? []);
  const first = ids[0] ?? "";
  switch (group.kind) {
    case "none":
      return { key: `none:${first}`, group, text: "", teams, state: "wrong", isFixed: true, isMatch: false };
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
 * Returns the rows of one question: every team's answer in the teams' order (a list's answers in the order written); a
 * team that gave none has a row that is never tapped: no answer is a wrong answer.
 * @param input - the question, its rules and the teams' sheets for it
 * @returns a "none" row for every team for a question whose answer type no phone answers
 */
export function markingRows(input: RowsInput): readonly MarkingRow[] {
  const type = input.question.answer.type;
  const answers = input.teams.map((team) => ({ team: team.id, given: own(input.answers, team.id) ?? null }));
  const byId = new Map(input.teams.map((team) => [team.id, team]));
  if (!GIVEN_TYPES.has(type)) return answers.map((answer) => rowOf({ kind: "none", teams: [answer.team] }, input, byId));
  // Because GIVEN_TYPES has just said the answer type is one of Given's. A team at a time: no two teams share a row.
  const groups = answers.flatMap((answer) => groupAnswers({ type: type as Given["type"], asks: input.asks }, [answer]));
  return groups.map((group) => rowOf(group, input, byId));
}

/**
 * Whether a row still waits for the host's tap: a written answer that is no perfect match and has no mark yet.
 * @param row - a row
 */
export function isWaiting(row: MarkingRow): boolean {
  return !row.isFixed && row.state === "open";
}
