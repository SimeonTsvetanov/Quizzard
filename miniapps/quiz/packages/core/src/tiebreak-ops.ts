// The tiebreak's edits (TIEBREAK-PLAN §1.3-1.4): add it once, remove it, keep it single and last, and take
// the questions an AI wrote for it (how many it still lacks, filling its empty ones first).
// An older Quizmage can duplicate it or add rounds after it (it does not know the kind), and the AI or a
// hand-edited file can bring two: `normalizeTiebreak` mends that on every open instead of refusing the
// file (limits.ts: a saved quiz never locks out). Same rules as ops.ts: a new quiz out, the same quiz
// object when nothing changes. Texts come from the caller.
import * as limits from "./limits.ts";
import type { Question, Quiz, Round, RoundDefaults } from "./model.ts";
import { type Env, defaultEnv } from "./ops.ts";
import { newQuestion } from "./question-ops.ts";
import { type Registries, defaultRegistries } from "./registries.ts";
import { isNumberAnswer } from "./answers/shapes.ts";
import { isApart, tiebreakOf } from "./rounds/apart.ts";
import { TIEBREAK_AI, TIEBREAK_KIND, TIEBREAK_SECONDS, TIEBREAK_START, shootoutQuestions } from "./rounds/tiebreak.ts";

/** The new tiebreak's questions: text questions of the kind's new answer type (a Number). */
function startQuestions(defaults: RoundDefaults, answerType: string, env: Env): readonly Question[] | undefined {
  const questions: Question[] = [];
  for (let index = 0; index < TIEBREAK_START; index += 1) {
    const question = newQuestion(defaults.questionKind, answerType, env);
    if (!question) return undefined;
    questions.push(question);
  }
  return questions;
}

/**
 * Adds the tiebreak at the end of the quiz with three empty Number questions. Its round defaults keep
 * the first answer type (Open): an older Quizmage that copies them or adds a question there gets a type
 * it knows; this version adds Numbers through the kind's `newAnswerType`. The same quiz when the quiz
 * already has one or the kind (or what it needs) is not registered.
 * @param quiz - the quiz
 * @param name - the round's name in the quiz's language (the core has no texts)
 * @param env - gives the ids and the registries
 */
export function addTiebreak(quiz: Quiz, name: string, env: Env = defaultEnv): Quiz {
  const kind = env.registries.rounds.get(TIEBREAK_KIND);
  if (!kind || tiebreakOf(quiz, env.registries.rounds)) return quiz;
  const defaults: RoundDefaults = {
    seconds: TIEBREAK_SECONDS,
    points: { value: limits.DEFAULT_POINTS },
    questionKind: env.registries.kinds.list()[0]?.id ?? "",
    answerType: env.registries.answers.list()[0]?.id ?? "",
  };
  const id = env.ids();
  const questions = startQuestions(defaults, kind.newAnswerType ?? defaults.answerType, env);
  if (!questions) return quiz;
  const round: Round = { id, kind: kind.id, name: limits.cut(name, limits.ROUND_NAME_MAX), defaults, questions };
  return { ...quiz, rounds: [...quiz.rounds, round] };
}

/**
 * Removes the tiebreak with its questions; the same quiz when it has none.
 * @param quiz - the quiz
 * @param registries - which round kinds stand apart
 */
export function removeTiebreak(quiz: Quiz, registries: Registries = defaultRegistries): Quiz {
  if (!tiebreakOf(quiz, registries.rounds)) return quiz;
  return { ...quiz, rounds: quiz.rounds.filter((round) => !isApart(round, registries.rounds)) };
}

/** Whether the quiz has at most one round apart, and that one last. */
function isNormal(quiz: Quiz, registries: Registries): boolean {
  const apart = quiz.rounds.filter((round) => isApart(round, registries.rounds));
  return apart.length === 0 || (apart.length === 1 && quiz.rounds.at(-1) === apart[0]);
}

/**
 * Keeps the tiebreak single and last, losing nothing: the first round apart stays and moves to the end;
 * the questions of any other round apart join it while it has room (50), else that round becomes a
 * standard round where it stands. The same quiz object when it is already so.
 * @param quiz - the quiz
 * @param registries - which round kinds stand apart, and the free kind a round that does not fit becomes
 */
export function normalizeTiebreak(quiz: Quiz, registries: Registries = defaultRegistries): Quiz {
  const keeper = tiebreakOf(quiz, registries.rounds);
  if (!keeper || isNormal(quiz, registries)) return quiz;
  const free = registries.rounds.list().find((kind) => kind.apart !== true && kind.shape === undefined)?.id ?? keeper.kind;
  let questions = keeper.questions;
  const played: Round[] = [];
  for (const round of quiz.rounds) {
    if (round === keeper) continue;
    if (!isApart(round, registries.rounds)) played.push(round);
    else if (questions.length + round.questions.length <= limits.MAX_QUESTIONS_PER_ROUND) questions = [...questions, ...round.questions];
    else played.push({ ...round, kind: free });
  }
  return { ...quiz, rounds: [...played, { ...keeper, questions }] };
}

/**
 * How many tiebreak questions the quiz lacks to have the 5 an AI writes: 5 less those the shootout can play
 * (none when it has 5 or more; 5 when it has no tiebreak).
 * @param quiz - the quiz
 * @param registries - which round kinds stand apart
 */
export function missingTiebreak(quiz: Quiz, registries: Registries = defaultRegistries): number {
  const round = tiebreakOf(quiz, registries.rounds);
  return Math.max(0, TIEBREAK_AI - (round ? shootoutQuestions(round).length : 0));
}

/**
 * Whether a tiebreak question is as "Add question" or a top-up leaves it: an empty Number with nothing else
 * written — the place a question written later goes (a question the author began is never replaced).
 * @param question - a tiebreak question
 */
export function isBlankTiebreakQuestion(question: Question): boolean {
  const { answer } = question;
  const isEmptyNumber = isNumberAnswer(answer) && answer.value === undefined && (answer.unit ?? "").trim() === "";
  const hasText = [question.prompt, question.explanation ?? "", question.note ?? ""].some((text) => text.trim() !== "");
  return isEmptyNumber && !hasText && question.media === undefined && question.answerMedia === undefined;
}

/**
 * The quiz with new tiebreak questions (an AI's): they take the places of the tiebreak's empty questions
 * first, in order, then follow its other questions, up to 50 in all. A quiz without a tiebreak gets one
 * (named `name`) holding only them. The same quiz when there are none or the kind is not registered.
 * @param quiz - the quiz
 * @param questions - the new questions
 * @param name - the name of a new tiebreak, in the quiz's language
 * @param env - gives the ids and the registries
 */
export function fillTiebreak(quiz: Quiz, questions: readonly Question[], name: string, env: Env = defaultEnv): Quiz {
  if (questions.length === 0) return quiz;
  const isNew = tiebreakOf(quiz, env.registries.rounds) === undefined;
  const made = isNew ? addTiebreak(quiz, name, env) : quiz;
  const round = tiebreakOf(made, env.registries.rounds);
  if (!round) return quiz;
  const queue = [...questions];
  const kept = isNew ? [] : round.questions.map((one) => (isBlankTiebreakQuestion(one) ? (queue.shift() ?? one) : one));
  const filled = { ...round, questions: [...kept, ...queue].slice(0, limits.MAX_QUESTIONS_PER_ROUND) };
  return { ...made, rounds: made.rounds.map((one) => (one === round ? filled : one)) };
}
