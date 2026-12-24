// What "Make a quiz with AI" put right while it read the answer, said by what it was (audit 2026-12-11, B-11, A-06):
// not "11 details were adjusted" but "1 tiebreak question left out, 2 times set within 5 to 600 seconds, 3 texts
// shortened". Pure, so every wording is unit tested; the issues come from core's reading (draft/convert.ts, tiebreak.ts),
// each with its code and place.
import "./texts.ts";
import { MAX_POINTS, MAX_SECONDS, MIN_SECONDS } from "@simeonts/quizzard-quiz-core";
import type { DraftCode, DraftIssue } from "@simeonts/quizzard-quiz-core/draft";
import type { Translate } from "../../i18n/translate.ts";

/** The kinds of change a person can tell apart, in the order they are said. */
const GROUPS = ["quizName", "tiebreakLeftOut", "times", "points", "texts", "numbers", "lists", "names", "ignored", "tiebreak", "language", "other"] as const;

/** One kind of change. */
type Group = (typeof GROUPS)[number];

/** The kind of change of each code that is put right while reading. */
const GROUP_OF: Partial<Readonly<Record<DraftCode, Group>>> = {
  "text-too-long": "texts",
  "number-out-of-range": "numbers",
  "number-invalid": "numbers",
  "list-too-long": "lists",
  "name-missing": "names",
  "field-ignored": "ignored",
  "language-unknown": "language",
  "tiebreak-moved": "tiebreak",
  "tiebreak-twice": "tiebreak",
  "tiebreak-ignored": "tiebreak",
  "too-many-questions": "tiebreak",
};

/**
 * The codes that stop a question of a played round (core draft/answers.ts, convert.ts). Only a tiebreak question is
 * read quietly — its problems are `fixed` and it is left out instead (core draft/tiebreak.ts) — so a `fixed` issue
 * with one of them is a tiebreak question that was dropped (A-06: "a tiebreak without a number is dropped" silently).
 */
const LEFT_OUT: ReadonlySet<DraftCode> = new Set<DraftCode>(["question-no-text", "answer-missing", "number-invalid", "wrong-type", "options-count", "option-empty", "correct-missing", "correct-unknown", "accepted-too-few", "digit-invalid"]);
/** The question an issue is in: `tiebreak[3]`, `rounds[5].questions[0]` (a tiebreak written as a round). */
const QUESTION_PATH = /^(?:tiebreak|rounds\[\d+\]\.questions)\[\d+\]/;

/** The kind of change of one issue: the quiz's own name is said by name, a time and points by what they are. */
function groupOf(issue: DraftIssue): Group {
  if (issue.code === "text-too-long" && issue.path === "name") return "quizName";
  if (issue.code === "number-out-of-range" && issue.path.endsWith(".seconds")) return "times";
  if (issue.code === "number-out-of-range" && issue.path.endsWith(".points")) return "points";
  if (LEFT_OUT.has(issue.code) && QUESTION_PATH.test(issue.path)) return "tiebreakLeftOut";
  return GROUP_OF[issue.code] ?? "other";
}

/** What is counted once: a question left out once, whatever was wrong with it; every other issue on its own. */
function countKey(issue: DraftIssue, group: Group, index: number): string {
  return group === "tiebreakLeftOut" ? (QUESTION_PATH.exec(issue.path)?.[0] ?? String(index)) : String(index);
}

/**
 * Counts what was put right, by kind, in the order it is said; kinds with nothing are left out. A tiebreak question
 * that was left out counts once, however many things were wrong with it.
 * @param issues - the reading's `fixed` issues (an `error` is never among them once the quiz is made)
 */
export function adjustedCounts(issues: readonly DraftIssue[]): readonly { readonly group: Group; readonly count: number }[] {
  const seen = new Map<Group, Set<string>>();
  issues.forEach((issue, index) => {
    const group = groupOf(issue);
    const keys = seen.get(group) ?? new Set<string>();
    keys.add(countKey(issue, group, index));
    seen.set(group, keys);
  });
  return GROUPS.flatMap((group) => {
    const count = seen.get(group)?.size ?? 0;
    return count > 0 ? [{ group, count }] : [];
  });
}

/**
 * The sentence after "… is in your quizzes": how many details were put right and what they were; `""` for none.
 * @param t - the translator
 * @param issues - the reading's `fixed` issues
 */
export function adjustedText(t: Translate, issues: readonly DraftIssue[]): string {
  const counts = adjustedCounts(issues);
  if (counts.length === 0) return "";
  const list = counts.map(({ group, count }) => t(`ai.adjustedParts.${group}`, { count, min: MIN_SECONDS, max: MAX_SECONDS, maxPoints: MAX_POINTS })).join(", ");
  return t("ai.adjusted", { count: counts.reduce((sum, one) => sum + one.count, 0), list });
}
