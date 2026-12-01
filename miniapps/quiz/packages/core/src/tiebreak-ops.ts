// The tiebreak's edits (TIEBREAK-PLAN §1.3-1.4): add it once, remove it, and keep it single and last.
// An older Quizzard can duplicate it or add rounds after it (it does not know the kind), and the AI or a
// hand-edited file can bring two: `normalizeTiebreak` mends that on every open instead of refusing the
// file (limits.ts: a saved quiz never locks out). Same rules as ops.ts: a new quiz out, the same quiz
// object when nothing changes. Texts come from the caller.
import * as limits from "./limits.ts";
import type { Question, Quiz, Round, RoundDefaults } from "./model.ts";
import { type Env, defaultEnv } from "./ops.ts";
import { newQuestion } from "./question-ops.ts";
import { type Registries, defaultRegistries } from "./registries.ts";
import { isApart, tiebreakOf } from "./rounds/apart.ts";
import { TIEBREAK_KIND, TIEBREAK_SECONDS, TIEBREAK_START } from "./rounds/tiebreak.ts";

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
 * the first answer type (Open): an older Quizzard that copies them or adds a question there gets a type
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
