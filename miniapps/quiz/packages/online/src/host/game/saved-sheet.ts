// One team's saved sheet read back for saved.ts: its answers, marks, final answers, rounds by hand and rounds closed,
// fitted to the quiz as it is now (it may have been edited since) — each answer cleaned as the game keeps it, marks
// only for questions answered alone, a list's marks one per answer asked for. Read with hand checks. Pure.
import { type Solo, type SoloQuiz, answersOf, cleanGiven } from "@simeonts/quizzard-quiz-player/kit";

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Entries of a saved record that `keep` takes; nothing when it is no record. */
function entriesOf<T>(value: unknown, keep: (key: string, entry: unknown) => T | null | undefined): Readonly<Record<string, T>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => {
    const kept = keep(key, entry);
    return kept === null || kept === undefined ? [] : [[key, kept] as const];
  }));
}

/** The strings of a saved list that `keep` takes, once each. */
function idsOf(value: unknown, keep: (id: string) => boolean): readonly string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && keep(id)))] : [];
}

/** A list's saved marks: one per answer asked for, each `true`, `false` or `null`; none marked = nothing. */
function itemMarksOf(value: unknown, asks: number): readonly (boolean | null)[] | null {
  if (!Array.isArray(value) || !value.every((mark): mark is boolean | null => mark === null || typeof mark === "boolean")) return null;
  const marks = Array.from({ length: asks }, (_, index) => value[index] ?? null);
  return marks.some((mark) => mark !== null) ? marks : null;
}

/**
 * Returns a team's sheet as saved, fitted to the quiz; an empty one for anything else.
 * @param value - the saved sheet; anything
 * @param quiz - the quiz as it is now
 */
export function readSheet(value: unknown, quiz: SoloQuiz): Solo {
  const asksOf = (id: string): number => {
    const placed = quiz.questions.get(id);
    return placed === undefined ? 0 : answersOf(placed, quiz);
  };
  const isList = (id: string): boolean => quiz.questions.get(id)?.question.answer.type === "list";
  const saved = isRecord(value) ? value : {};
  const answers = entriesOf(saved["answers"], (id, given) => {
    const placed = quiz.questions.get(id);
    return placed && asksOf(id) > 0 ? cleanGiven(placed.question, given, asksOf(id)) : null;
  });
  const marks = entriesOf(saved["marks"], (id, mark) => (typeof mark === "boolean" && asksOf(id) > 0 && !isList(id) ? mark : null));
  const itemMarks = entriesOf(saved["itemMarks"], (id, list) => (isList(id) && asksOf(id) > 0 ? itemMarksOf(list, asksOf(id)) : null));
  const isQuestion = (id: string): boolean => asksOf(id) > 0;
  const isRound = (id: string): boolean => quiz.rounds.has(id);
  const locked = idsOf(saved["locked"], isQuestion);
  const byHand = idsOf(saved["byHand"], isRound);
  const closed = idsOf(saved["closed"], isRound);
  return { answers, marks, ...(Object.keys(itemMarks).length > 0 ? { itemMarks } : {}), ...(locked.length > 0 ? { locked } : {}), ...(byHand.length > 0 ? { byHand } : {}), ...(closed.length > 0 ? { closed } : {}) };
}
