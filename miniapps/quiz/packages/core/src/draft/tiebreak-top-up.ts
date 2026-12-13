// The tiebreak questions every "Add a round with AI" brings (DECISIONS 2026-12-13): 3 new ones after those the quiz
// has — its empty places filled first (`fillTiebreak`), the rest appended, up to 50; a tiebreak made when it has none —
// and their Undo, which takes back exactly those: an empty place filled is empty again, nothing else changes.
import * as limits from "../limits.ts";
import type { Question, Quiz } from "../model.ts";
import { type Env, defaultEnv } from "../ops.ts";
import { type Registries, defaultRegistries } from "../registries.ts";
import { isApart, tiebreakOf } from "../rounds/apart.ts";
import { TIEBREAK_AI_ROUND } from "../rounds/tiebreak.ts";
import { fillTiebreak, isBlankTiebreakQuestion } from "../tiebreak-ops.ts";

/** What a top-up did: the quiz after it, and what Undo needs to take it back. */
export interface TiebreakTopUp {
  readonly quiz: Quiz;
  /** The new questions that went in, in order (fewer than given when the tiebreak was full). */
  readonly added: readonly Question[];
  /** The empty questions the new ones took the places of, by the id of the new one. */
  readonly filled: ReadonlyMap<string, Question>;
  /** The quiz had no tiebreak: the top-up made it. */
  readonly isCreated: boolean;
}

/**
 * Questions the quiz's tiebreak can still take: 50 less its written ones (an empty one is a place to fill).
 * @param quiz - the quiz
 * @param registries - which round kinds stand apart
 */
export function tiebreakRoom(quiz: Quiz, registries: Registries = defaultRegistries): number {
  const written = tiebreakOf(quiz, registries.rounds)?.questions.filter((question) => !isBlankTiebreakQuestion(question)).length ?? 0;
  return Math.max(0, limits.MAX_QUESTIONS_PER_ROUND - written);
}

/**
 * How many new tiebreak questions "Add a round with AI" asks for: 3, fewer when the tiebreak has less room, none when full.
 * @param quiz - the quiz
 * @param registries - which round kinds stand apart
 */
export function tiebreakAsk(quiz: Quiz, registries: Registries = defaultRegistries): number {
  return Math.min(TIEBREAK_AI_ROUND, tiebreakRoom(quiz, registries));
}

/**
 * Puts new tiebreak questions after the quiz's own: every written question stays where it is, empty ones are filled
 * first, the rest follow, as many as fit in 50; a quiz without a tiebreak gets one (named `name`) holding only them.
 * @param quiz - the quiz
 * @param questions - the new questions
 * @param name - the name of a new tiebreak, in the quiz's language
 * @param env - gives the ids and the registries
 */
export function topUpTiebreak(quiz: Quiz, questions: readonly Question[], name: string, env: Env = defaultEnv): TiebreakTopUp {
  const before = tiebreakOf(quiz, env.registries.rounds);
  const next = fillTiebreak(quiz, questions, name, env);
  const after = tiebreakOf(next, env.registries.rounds);
  const ids = new Set(questions.map((question) => question.id));
  const added = after?.questions.filter((question) => ids.has(question.id)) ?? [];
  const filled = new Map<string, Question>();
  after?.questions.forEach((question, index) => {
    const old = before?.questions[index];
    if (ids.has(question.id) && old !== undefined && isBlankTiebreakQuestion(old)) filled.set(question.id, old);
  });
  return { quiz: next, added, filled, isCreated: before === undefined && after !== undefined };
}

/**
 * Takes a top-up back: its questions leave the tiebreak (an empty place they filled is empty again), and a tiebreak the
 * top-up made goes when nothing else is left in it. Every other question — written since, or there before — stays.
 * @param quiz - the quiz now
 * @param topUp - what the top-up did
 * @param registries - which round kinds stand apart
 */
export function takeBackTopUp(quiz: Quiz, topUp: TiebreakTopUp, registries: Registries = defaultRegistries): Quiz {
  const round = tiebreakOf(quiz, registries.rounds);
  if (!round || topUp.added.length === 0) return quiz;
  const ids = new Set(topUp.added.map((question) => question.id));
  const questions = round.questions.flatMap((question) => {
    if (!ids.has(question.id)) return [question];
    const old = topUp.filled.get(question.id);
    return old ? [old] : [];
  });
  if (topUp.isCreated && questions.length === 0) return { ...quiz, rounds: quiz.rounds.filter((one) => !isApart(one, registries.rounds)) };
  return { ...quiz, rounds: quiz.rounds.map((one) => (one === round ? { ...round, questions } : one)) };
}
