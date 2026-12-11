// What "Make a quiz with AI" put right while it read the answer, said by what it was (audit 2026-12-11, B-11): not
// "11 details were adjusted" but "the quiz's name and 3 texts shortened, 8 numbers set within their limits". Pure, so
// every wording is unit tested; the issues come from core's reading (draft/convert.ts), each with its code and place.
import type { DraftCode, DraftIssue } from "@simeonts/quizzard-quiz-core/draft";
import type { Translate } from "../../i18n/translate.ts";

/** The kinds of change a person can tell apart, in the order they are said. */
const GROUPS = ["quizName", "texts", "numbers", "lists", "names", "ignored", "tiebreak", "language", "other"] as const;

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

/** The kind of change of one issue: the quiz's own name is said by name, the rest by what they are. */
function groupOf(issue: DraftIssue): Group {
  if (issue.code === "text-too-long" && issue.path === "name") return "quizName";
  return GROUP_OF[issue.code] ?? "other";
}

/**
 * Counts what was put right, by kind, in the order it is said; kinds with nothing are left out.
 * @param issues - the reading's `fixed` issues (an `error` is never among them once the quiz is made)
 */
export function adjustedCounts(issues: readonly DraftIssue[]): readonly { readonly group: Group; readonly count: number }[] {
  const counts = new Map<Group, number>();
  for (const issue of issues) counts.set(groupOf(issue), (counts.get(groupOf(issue)) ?? 0) + 1);
  return GROUPS.flatMap((group) => {
    const count = counts.get(group) ?? 0;
    return count > 0 ? [{ group, count }] : [];
  });
}

/**
 * The sentence after "… is in your quizzes": how many details were put right and what they were; `""` for none.
 * @param t - the translator
 * @param issues - the reading's `fixed` issues
 */
export function adjustedText(t: Translate, issues: readonly DraftIssue[]): string {
  if (issues.length === 0) return "";
  const list = adjustedCounts(issues).map(({ group, count }) => t(`ai.adjustedParts.${group}`, { count })).join(", ");
  return t("ai.adjusted", { count: issues.length, list });
}
