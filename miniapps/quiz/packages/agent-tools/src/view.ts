// What the reading tools show of a quiz: compact JSON with ids, texts and what is missing — an answer in the same
// fields the draft format writes it in (`a`, `options` + `correct`, `accepted`, `digit`, `number`), so an assistant
// reads a question the way it writes one. Never a file's bytes or its `data:` still: only its name and type.
import {
  type Answer, type MediaEntry, type Question, type Registries, type Round, acceptedItems, digitOf, isApart, isChoiceAnswer, isNumberAnswer, isOpenAnswer, isSupported,
  isTrueFalseAnswer, missingParts, playedRounds, quizLang, unfinishedCount, unfinishedQuestions,
} from "@simeonts/quizzard-quiz-core";
import { kindOut } from "./result.ts";
import type { Json, JsonObject, QuizSummary, StoredQuiz } from "./types.ts";

/** The most characters of accepted answers one question shows (a Golden pyramid list may hold 60 of 300 each). */
const ACCEPTED_ROOM = 6000;

/**
 * A quiz as a list shows it — for the tools and for a workspace that builds its list from whole quizzes.
 * @param stored - the quiz and whether it is open
 * @param registries - the kinds this version knows
 */
export function summaryOf(stored: Pick<StoredQuiz, "quiz" | "isOpen">, registries: Registries): QuizSummary {
  const { quiz } = stored;
  return {
    id: quiz.id,
    name: quiz.name,
    language: quizLang(quiz.language),
    updatedAt: quiz.updatedAt,
    isOpen: stored.isOpen,
    rounds: playedRounds(quiz, registries.rounds).length,
    questions: quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0),
    unfinished: unfinishedQuestions(quiz, registries).length,
  };
}

/** The accepted answers that fit in the room, and how many were left out. */
function acceptedOut(answer: Answer): JsonObject {
  const all = acceptedItems(answer);
  let used = 0;
  const kept = all.filter((item) => (used += item.length + 3) <= ACCEPTED_ROOM);
  return kept.length === all.length ? { accepted: kept } : { accepted: kept, acceptedLeftOut: all.length - kept.length };
}

/**
 * An answer in the draft's fields.
 * @param answer - a question's answer
 * @param registries - the kinds this version knows: an answer type it does not know is not named
 */
export function answerOut(answer: Answer, registries: Registries): JsonObject {
  if (isOpenAnswer(answer)) return { a: answer.text };
  if (isTrueFalseAnswer(answer)) return { a: answer.correct };
  if (isChoiceAnswer(answer)) {
    const correct = answer.options.flatMap((option, index) => (answer.correct.includes(option.id) ? [index + 1] : []));
    return { options: answer.options.map((option) => option.text), correct };
  }
  if (isNumberAnswer(answer)) return { number: answer.value ?? null, ...(answer.unit === undefined ? {} : { unit: answer.unit }) };
  if (answer.type === "list") return acceptedOut(answer);
  if (answer.type === "digit") return { digit: digitOf(answer) };
  return answer.type === "none" ? {} : { answerType: kindOut(answer.type, registries.answers) };
}

/** A file as an answer names it: what it is and what it is called — never its bytes or its still. */
function fileOut(id: string | undefined, media: readonly MediaEntry[]): Json | undefined {
  if (id === undefined) return undefined;
  const entry = media.find((candidate) => candidate.id === id);
  if (!entry) return { missing: true };
  return { type: entry.type, name: entry.name, ...(entry.seconds === undefined ? {} : { seconds: entry.seconds }), ...(entry.credit === undefined ? {} : { credit: entry.credit }) };
}

/** What a question still lacks: the core's parts, then its round's own rule for its place (a pyramid's n answers). */
function missingOf(round: Round, question: Question, index: number, registries: Registries): readonly string[] {
  const kind = registries.rounds.get(round.kind);
  if (!isSupported(question, registries) || kind?.statesTask === true) return [];
  const parts = missingParts(question);
  if (parts.length > 0 || (kind?.isQuestionComplete?.(question, index) ?? true)) return parts;
  return ["accepted"];
}

/**
 * One question as `get_round` shows it.
 * @param round - its round
 * @param index - its place in the round, from 0
 * @param media - the descriptions of the quiz's files
 * @param registries - the kinds this version knows
 */
export function questionOut(round: Round, index: number, media: readonly MediaEntry[], registries: Registries): JsonObject {
  const question = round.questions[index];
  if (!question) return {};
  const missing = missingOf(round, question, index, registries);
  const file = fileOut(question.media?.id, media);
  const answerPicture = fileOut(question.answerMedia?.id, media);
  return {
    id: question.id,
    position: index + 1,
    kind: kindOut(question.kind, registries.kinds),
    q: question.prompt,
    ...answerOut(question.answer, registries),
    ...(question.explanation === undefined ? {} : { explanation: question.explanation }),
    ...(question.note === undefined ? {} : { note: question.note }),
    ...(question.seconds === undefined ? {} : { seconds: question.seconds }),
    ...(question.points === undefined ? {} : { points: question.points.value }),
    ...(question.points?.note === undefined ? {} : { pointsNote: question.points.note }),
    ...(file === undefined ? {} : { file }),
    ...(answerPicture === undefined ? {} : { answerPicture }),
    ...(question.music === undefined ? {} : { hasMusic: true }),
    ...(isSupported(question, registries) ? {} : { notSupported: true }),
    ...(missing.length === 0 ? {} : { missing }),
  };
}

/**
 * A round without its questions: what it is, its numbers and how many questions it has.
 * @param round - the round
 * @param index - its place among all rounds, from 0
 * @param registries - the kinds this version knows
 */
export function roundOut(round: Round, index: number, registries: Registries): JsonObject {
  const isFixed = registries.rounds.get(round.kind)?.shape !== undefined;
  return {
    id: round.id,
    position: index + 1,
    type: kindOut(round.kind, registries.rounds),
    name: round.name,
    questions: round.questions.length,
    unfinished: unfinishedCount(round, registries),
    seconds: round.defaults.seconds,
    ...(isFixed ? {} : { points: round.defaults.points.value }),
    ...(isFixed || round.defaults.points.note === undefined ? {} : { pointsNote: round.defaults.points.note }),
    ...numbersOf(round),
    ...(isApart(round, registries.rounds) ? { isTiebreak: true } : {}),
    ...(isFixed ? { fixedShape: true } : {}),
    ...(round.answersTogether === true ? { answersTogether: true } : {}),
    ...(round.manualAdvance === true ? { manualAdvance: true } : {}),
    hasRules: round.rules !== undefined,
  };
}

/** The whole numbers a special round keeps for itself (a Safe's bonus, the prizes, a free game's points). */
function numbersOf(round: Round): JsonObject {
  const numbers = Object.entries(round.data ?? {}).flatMap(([key, value]) => (typeof value === "number" ? [[key, value] as const] : []));
  return numbers.length === 0 ? {} : { values: Object.fromEntries(numbers) };
}

/**
 * The quiz's files, counted: how many and how large — an outline never lists them.
 * @param media - the descriptions of the quiz's files
 */
export function mediaOut(media: readonly MediaEntry[]): JsonObject {
  return { files: media.length, bytes: media.reduce((sum, entry) => sum + entry.bytes, 0) };
}
