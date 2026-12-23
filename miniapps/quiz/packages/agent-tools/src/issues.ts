// The draft's problem list as sentences (core draft/issue.ts): what stops a call, and what was put right while
// reading. One wording for the pasted draft and for the tools, so an assistant that knows one knows the other.
// English: the words are for the assistant, which reads any language and answers the person in theirs.
import { clamp, cutAtWord } from "@simeonts/quizzard-quiz-core";
import { type DraftCode, type DraftIssue, type IssueValues, issueText } from "@simeonts/quizzard-quiz-core/draft";
import { RESULT_MAX, fail, fittingLines } from "./result.ts";
import type { Failure } from "./types.ts";

/** The room the list of problems may take in an answer, in characters. */
const ISSUES_ROOM = RESULT_MAX / 2;

/**
 * Issues as lines of a list.
 * @param issues - what a reading found
 * @param level - only these; all when left out
 */
export function issueLines(issues: readonly DraftIssue[], level?: DraftIssue["level"]): string[] {
  return issues.filter((issue) => level === undefined || issue.level === level).map((issue) => `- ${issueText(issue)}`);
}

/**
 * The refusal of a draft with errors; `undefined` when it has none.
 * @param issues - what the reading found
 * @param again - what to do: "Fix these and call add_round again"
 * @param withFixed - also list what was left out or put right: a tiebreak question that cannot be played is only "fixed"
 */
export function draftRefusal(issues: readonly DraftIssue[], again: string, withFixed = false): Failure | undefined {
  if (!issues.some((issue) => issue.level === "error")) return undefined;
  const lines = withFixed ? [...issueLines(issues, "fixed"), ...issueLines(issues, "error")] : issueLines(issues, "error");
  return fail(`Nothing was changed. ${again}:\n${fittingLines(lines, ISSUES_ROOM)}`);
}

/**
 * What was put right while reading, as the end of an answer's text; `""` when nothing was.
 * @param notes - sentences, one per thing put right
 */
export function notesText(notes: readonly string[]): string {
  if (notes.length === 0) return "";
  return `\nPut right while reading:\n${fittingLines(notes, ISSUES_ROOM)}`;
}

/**
 * A note in the draft's words for something a tool put right itself.
 * @param field - the input field
 * @param code - the rule
 * @param values - the rule's numbers
 */
export function fixedNote(field: string, code: DraftCode, values: IssueValues): string {
  return `- ${issueText({ level: "fixed", path: field, code, values })}`;
}

/**
 * A text brought to its longest length the way the draft does — at the end of a word, with "…" — and said when it was.
 * @param notes - the list the note goes to
 * @param field - the input field, for the note
 * @param text - the text as sent, trimmed
 * @param max - longest allowed, in characters
 */
export function fitText(notes: string[], field: string, text: string, max: number): string {
  const short = cutAtWord(text, max);
  if (short !== text) notes.push(fixedNote(field, "text-too-long", { max }));
  return short;
}

/**
 * A number brought to a whole number inside its range, as the core's edits do — and said when it was.
 * @param notes - the list the note goes to
 * @param field - the input field, for the note
 * @param value - the number as sent
 * @param range - the lowest and the highest allowed
 */
export function fitNumber(notes: string[], field: string, value: number, range: { readonly min: number; readonly max: number }): number {
  const used = clamp(Math.round(value), range.min, range.max);
  if (used !== value) notes.push(fixedNote(field, "number-out-of-range", { value, min: range.min, max: range.max, step: 1, used }));
  return used;
}
