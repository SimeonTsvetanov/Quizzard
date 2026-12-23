// What a person typed while a tool was at work is never lost (agents PLAN AG-02). A tool reads the quiz, works out
// the whole quiz after its change and hands that back — a moment later, or seconds later when pictures are fetched
// first. If the person changed the quiz meanwhile, their change is carried over into the tool's quiz, part by part
// (a question, a round's own values, the quiz's own values); where both changed the same part, or the person added,
// removed or moved something, there is no safe answer: the tool's change is refused and the assistant tries again.
import type { Question, Quiz, Round } from "@simeonts/quizzard-quiz-core";

/** Whether two values hold the same data (the core keeps what an edit does not touch, so most are the same object). */
function same(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** The names of the values two objects hold, without the ones looked at apart. */
function keysOf(a: object, b: object, apart: readonly string[]): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => !apart.includes(key));
}

/**
 * One object after both changes: the tool's, with every value only the person changed put in.
 * @returns `null` when both changed the same value differently
 */
function mergedValues<T extends object>(base: T, mine: T, theirs: T, apart: readonly string[]): T | null {
  let merged = theirs;
  for (const key of keysOf(base, mine, apart)) {
    const [was, typed, made]: unknown[] = [Reflect.get(base, key), Reflect.get(mine, key), Reflect.get(theirs, key)];
    if (same(was, typed) || same(typed, made)) continue;
    if (!same(was, made)) return null;
    merged = { ...merged, [key]: typed };
  }
  return merged;
}

/** Whether two quizzes have the same rounds with the same questions in the same places (their texts may differ). */
function hasSamePlaces(a: Quiz, b: Quiz): boolean {
  const places = (quiz: Quiz): string => JSON.stringify(quiz.rounds.map((round) => [round.id, round.questions.map((question) => question.id)]));
  return places(a) === places(b);
}

/** A round of the tool's quiz with the questions only the person changed put in; `null` when both changed one. */
function mergedQuestions(base: Round, mine: Round, theirs: readonly Round[]): ReadonlyMap<string, Question> | null {
  const typed = new Map<string, Question>();
  for (const [index, was] of base.questions.entries()) {
    const now = mine.questions[index];
    if (!now || same(was, now)) continue;
    const made = theirs.flatMap((round) => round.questions).find((question) => question.id === was.id);
    if (!made) return null;
    if (same(made, now)) continue;
    if (!same(made, was)) return null;
    typed.set(was.id, now);
  }
  return typed;
}

/** The tool's rounds with what the person changed in a round's own values and in single questions. */
function mergedRounds(base: Quiz, mine: Quiz, theirs: Quiz): readonly Round[] | null {
  if (same(base.rounds, mine.rounds)) return theirs.rounds;
  if (same(base.rounds, theirs.rounds)) return mine.rounds;
  if (!hasSamePlaces(base, mine)) return null;
  let rounds = theirs.rounds;
  for (const [index, was] of base.rounds.entries()) {
    const now = mine.rounds[index];
    if (!now || same(was, now)) continue;
    const typed = mergedQuestions(was, now, rounds);
    if (!typed) return null;
    rounds = rounds.map((round) => ({ ...round, questions: round.questions.map((question) => typed.get(question.id) ?? question) }));
    if (same({ ...was, questions: [] }, { ...now, questions: [] })) continue;
    const made = rounds.find((round) => round.id === was.id);
    const values = made ? mergedValues(was, now, made, ["questions"]) : null;
    if (!values) return null;
    rounds = rounds.map((round) => (round.id === was.id ? values : round));
  }
  return rounds;
}

/**
 * The quiz to keep after a tool's change.
 * @param base - the quiz as the tool read it
 * @param current - the quiz as it is now (the person may have changed it since)
 * @param next - the quiz the tool made from `base`
 * @returns `next` with the person's changes in it; `null` when the two cannot be put together
 */
export function carryOver(base: Quiz, current: Quiz, next: Quiz): Quiz | null {
  if (current === base || same(base, current)) return next;
  // The time of the last change is the tool's: it is the newer one.
  const values = mergedValues(base, current, next, ["rounds", "updatedAt"]);
  const rounds = mergedRounds(base, current, next);
  return values && rounds ? { ...values, rounds } : null;
}
