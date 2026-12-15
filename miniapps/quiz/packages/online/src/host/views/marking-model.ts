// The host's marking view as data (online SPEC O6, B6; ARCHITECTURE §6 steps 7–9; screens H4a, H5a–H5c): one question at
// a time — its text, the right answer on top (`rightText`, as the phones get it), the rows of marking-rows.ts, how many
// still wait for a tap, Undo of the last mark, and once nothing waits each team's points for the question (given in by
// the game). Also the bar's main button meanwhile (`markingFace`). Pure; drawn by marking.ts.
import { phoneQuestion, rightText } from "@simeonts/quizzard-quiz-online-core";
import type { ExtensionFace } from "@simeonts/quizzard-quiz-player/kit";
import type { HostWords } from "../i18n/index.ts";
import { type MarkingRow, type MarkingTeam, type RowsInput, isWaiting, markingRows } from "./marking-rows.ts";

export { type MarkingRow, type MarkingTeam, type RowState, isWaiting } from "./marking-rows.ts";

/** The host's last mark, which Undo takes back: the row's answer as shown ("" = no answer) and ✓ or ✗. */
export interface LastMark {
  readonly text: string;
  readonly right: boolean;
}

/** What the marking view is made from: the question with its place in the round, and the teams' sheets for it. */
export interface MarkingInput extends Omit<RowsInput, "options"> {
  /** Its place in the round, from 1. */
  readonly no: number;
  /** How many questions the round has. */
  readonly of: number;
  /** The line over the heading: the round ("Round 1/4 · History"). */
  readonly kicker: string;
  /** Whether each question of the round has every answer marked, by place (the one on show is read from its rows). */
  readonly done: readonly boolean[];
  /** The last mark; left out = nothing to undo. */
  readonly last?: LastMark | undefined;
  /** Each team's points for the question, from the game (`null` = none of its own: the Safe); left out = not yet. */
  readonly points?: Readonly<Record<string, number | null>> | undefined;
}

/** A question of the round in the row of steps over the marking. */
export interface MarkingStep {
  readonly n: number;
  /** `current` = on show and still waiting; `done` = every answer marked. */
  readonly state: "done" | "current" | "todo";
}

/** A team's points for the question, shown once nothing waits (H5c). */
export interface TeamPoints {
  readonly team: MarkingTeam;
  /** How many of its answers are right, of `of` (1, or a list's n). */
  readonly right: number;
  readonly of: number;
  /** It gave nothing. */
  readonly isNone: boolean;
  /** Its points; `null` = the round counts them as a whole (no "+n" is shown). */
  readonly gain: number | null;
}

/** What the marking view shows. */
export interface MarkingModel {
  readonly questionId: string;
  readonly kicker: string;
  readonly prompt: string;
  readonly no: number;
  readonly of: number;
  readonly steps: readonly MarkingStep[];
  /** The right answer as one line (a list's accepted answers), as the phones get it. */
  readonly right: string;
  /** A Golden pyramid's question: a row per answer of a list, two columns where the screen is wide. */
  readonly isList: boolean;
  readonly teams: readonly MarkingTeam[];
  readonly rows: readonly MarkingRow[];
  /** The rows still waiting for a tap (open or proposed). */
  readonly left: number;
  /** The mark Undo takes back; `null` = nothing to undo. */
  readonly undo: LastMark | null;
  /** Each team's points once nothing waits and the game has counted them; else `null`. */
  readonly points: readonly TeamPoints[] | null;
}

/** The round's questions as steps: the one on show is done once none of its rows waits. */
function stepsOf(input: MarkingInput, left: number): readonly MarkingStep[] {
  return Array.from({ length: input.of }, (_, index): MarkingStep => {
    const n = index + 1;
    if (n === input.no) return { n, state: left === 0 ? "done" : "current" };
    return { n, state: input.done[index] === true ? "done" : "todo" };
  });
}

/** Each team's points: its right answers counted from the rows, its gain from the game. */
function pointsOf(input: MarkingInput, rows: readonly MarkingRow[], points: Readonly<Record<string, number | null>>): readonly TeamPoints[] {
  return input.teams.map((team): TeamPoints => {
    const isIn = (row: MarkingRow): boolean => row.teams.some((member) => member.id === team.id);
    const right = rows.filter((row) => row.state === "right" && row.group.kind !== "none" && isIn(row)).length;
    const isNone = rows.some((row) => row.group.kind === "none" && isIn(row));
    const gain = Object.hasOwn(points, team.id) ? (points[team.id] ?? null) : null;
    return { team, right, of: Math.max(1, input.asks), isNone, gain };
  });
}

/**
 * Returns what the marking view shows for one question.
 * @param input - the question, its place, the teams and their sheets for it, the last mark and the game's points
 */
export function markingModel(input: MarkingInput): MarkingModel {
  const { question } = input;
  const phone = phoneQuestion({ question, no: input.no, of: input.of }, input.asks);
  const rows = markingRows({ ...input, ...(phone?.options === undefined ? {} : { options: phone.options }) });
  const left = rows.filter(isWaiting).length;
  return {
    questionId: question.id,
    kicker: input.kicker,
    prompt: question.prompt,
    no: input.no,
    of: input.of,
    steps: stepsOf(input, left),
    right: rightText(question, input.labels),
    isList: question.answer.type === "list",
    teams: input.teams,
    rows,
    left,
    undo: input.last ?? null,
    points: left === 0 && input.points !== undefined ? pointsOf(input, rows, input.points) : null,
  };
}

/**
 * Returns the bar's main button while the host marks: "Next", off while a row still waits for a tap.
 * @param model - the marking on show
 * @param words - the host's words
 */
export function markingFace(model: Pick<MarkingModel, "left">, words: Pick<HostWords, "next">): ExtensionFace {
  return { icon: "right", text: words.next, off: model.left > 0 };
}
