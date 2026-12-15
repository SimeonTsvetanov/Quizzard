// Shared by the online game's tests: generated quizzes with every round kind (standard with every answer type answered
// alone, a Golden pyramid, a Safe, "Make the quizmaster laugh", a free game), what a team gives and how the host marks
// it, and the games built from them with the player's own `createGame`.
import type { Answer, Given, Question, QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { type GameState, createGame } from "@simeonts/quizzard-quiz-player";
import { type SoloQuiz, soloQuiz } from "@simeonts/quizzard-quiz-player/kit";
import fc from "fast-check";

/** The round kinds a generated quiz holds. */
export type RoundKindId = "standard" | "pyramid" | "safe" | "laugh" | "task";
export const ROUND_KINDS: readonly RoundKindId[] = ["standard", "pyramid", "safe", "laugh", "task"];

const OPTIONS = [{ id: "a", text: "Mars" }, { id: "b", text: "Europa" }, { id: "c", text: "Venus" }];

function question(id: string, answer: Answer, points?: number): Question {
  return { id, kind: "text", prompt: `${id}?`, answer, ...(points === undefined ? {} : { points: { value: points } }) };
}

function round(id: string, kind: RoundKindId, questions: readonly Question[], data?: Readonly<Record<string, unknown>>): Round {
  return { id, kind, name: id, defaults: { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions, ...(data ? { data } : {}) };
}

/** An answer of a type answered alone, with its right value. */
const anyAloneAnswer: fc.Arbitrary<Answer> = fc.oneof(
  fc.subarray(["a", "b", "c"], { minLength: 1 }).map((correct): Answer => ({ type: "choice", options: OPTIONS, correct })),
  fc.boolean().map((correct): Answer => ({ type: "trueFalse", correct })),
  fc.constantFrom("Paris", "Lima").map((text): Answer => ({ type: "open", text })),
  fc.integer({ min: -5, max: 50 }).map((value): Answer => ({ type: "number", value })),
  fc.integer({ min: 0, max: 9 }).map((digit): Answer => ({ type: "digit", digit })),
);

/** A round of a kind, its id `r<n>` and its questions `r<n>q<i>`. */
function anyRound(kind: RoundKindId, n: number): fc.Arbitrary<Round> {
  const id = `r${String(n)}`;
  const qid = (index: number): string => `${id}q${String(index)}`;
  switch (kind) {
    case "standard":
      return fc.array(fc.tuple(anyAloneAnswer, fc.option(fc.integer({ min: 0, max: 3 }), { nil: undefined })), { minLength: 1, maxLength: 4 })
        .map((entries) => round(id, kind, entries.map(([answer, points], index) => question(qid(index), answer, points))));
    case "pyramid":
      return fc.constant(round(id, kind, [1, 2, 3, 4].map((asks, index) => question(qid(index), { type: "list", items: Array.from({ length: asks + 1 }, (_, item) => `Item ${String(item)}`) }))));
    case "safe":
      return fc.tuple(fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 1, maxLength: 5 }), fc.integer({ min: 0, max: 5 }))
        .map(([digits, bonus]) => round(id, kind, digits.map((digit, index) => question(qid(index), { type: "digit", digit })), { bonus }));
    case "laugh":
    case "task":
      return fc.constant(round(id, kind, [question(qid(0), { type: "none" })]));
    default:
      return fc.constant(round(id, "standard", []));
  }
}

/** A quiz file with the given round kinds in order. */
export function anyQuizFile(kinds: readonly RoundKindId[] = ROUND_KINDS): fc.Arbitrary<QuizFile> {
  return fc.tuple(...kinds.map((kind, index) => anyRound(kind, index + 1))).map((rounds) => quizFile(rounds));
}

/** A quiz file of these rounds. */
export function quizFile(rounds: readonly Round[], teams = 1): QuizFile {
  return { format: "quizzard-quiz", version: 1, media: [], quiz: { id: "online", name: "Online", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2026-12-15T10:00:00.000Z", language: "en", settings: { teams }, rounds } };
}

/** The quiz as the solo moves read it. */
export function quizOf(file: QuizFile): SoloQuiz {
  return soloQuiz(file.quiz, "en");
}

/** A new game of a file with `teams` default teams. */
export function gameOf(file: QuizFile, teams = 1): GameState {
  return createGame({ ...file, quiz: { ...file.quiz, settings: { teams } } }, { teamName: (n) => `Team ${String(n)}` });
}

/** A list's answer: right items, a wrong one, an empty one, a repeat. */
const anyItem = fc.constantFrom("Item 0", "Item 1", "Item 2", "Item 3", "Item 4", "wrong", "", "item 0");

/** Something a team may give for a question — of its type, mostly fitting, sometimes nothing. */
export function anyGiven(question: Question, asks: number): fc.Arbitrary<Given | undefined> {
  const { answer } = question;
  let given: fc.Arbitrary<Given>;
  switch (answer.type) {
    case "choice":
      given = fc.subarray(["a", "b", "c"]).map((picked): Given => ({ type: "choice", picked }));
      break;
    case "trueFalse":
      given = fc.boolean().map((value): Given => ({ type: "trueFalse", value }));
      break;
    case "open":
      given = fc.constantFrom("Paris", "paris ", "Lima", "x", "").map((text): Given => ({ type: "open", text }));
      break;
    case "number":
      given = fc.constantFrom("0", "7", "42", "-5", "abc", "").map((text): Given => ({ type: "number", text }));
      break;
    case "digit":
      given = fc.integer({ min: 0, max: 9 }).map((digit): Given => ({ type: "digit", digit }));
      break;
    case "list":
      given = fc.array(anyItem, { minLength: asks, maxLength: asks }).map((items): Given => ({ type: "list", items }));
      break;
    default:
      return fc.constant(undefined);
  }
  return fc.option(given, { nil: undefined, freq: 5 });
}

/** One team's play of a quiz: an answer per question (or none), a mark per question and per answer of a list. */
export interface Play {
  readonly given: Readonly<Record<string, Given | undefined>>;
  readonly marks: Readonly<Record<string, boolean>>;
  readonly items: Readonly<Record<string, readonly boolean[]>>;
  /** Points typed for a round kept by hand (Laugh, Task). */
  readonly typed: Readonly<Record<string, number>>;
}

/** How many answers a question takes on the slide in these test quizzes (a pyramid's n, else 1, a "none" 0). */
export function asksOf(round: Round, index: number): number {
  if (round.kind === "pyramid") return index + 1;
  return round.kind === "laugh" || round.kind === "task" ? 0 : 1;
}

/** A team's play of a quiz file. */
export function anyPlay(file: QuizFile): fc.Arbitrary<Play> {
  const questions = file.quiz.rounds.flatMap((each) => each.questions.map((entry, index) => ({ round: each, question: entry, asks: asksOf(each, index) })));
  const given = fc.record(Object.fromEntries(questions.map(({ question: entry, asks }) => [entry.id, anyGiven(entry, asks)])));
  const marks = fc.record(Object.fromEntries(questions.map(({ question: entry }) => [entry.id, fc.boolean()])));
  const items = fc.record(Object.fromEntries(questions.map(({ question: entry, asks }) => [entry.id, fc.array(fc.boolean(), { minLength: asks, maxLength: asks })])));
  const typed = fc.record(Object.fromEntries(file.quiz.rounds.map((each) => [each.id, fc.integer({ min: 0, max: 9 })])));
  return fc.record({ given, marks, items, typed });
}
