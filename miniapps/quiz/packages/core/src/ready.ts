// Whether a question is ready to be played, free of Zod: the player and the exported page (play.ts) ask it of
// the tiebreak's questions, which the shootout plays only when finished. The registries' kinds and answer
// types use the same checks (answers/*.ts, kinds/kind.ts), so the creator and the stage never disagree.
import type { Answer, MediaType, Question } from "./model.ts";
import { MAX_OPTIONS, MIN_OPTIONS } from "./limits.ts";
import { isChoiceAnswer, isOpenAnswer, isTrueFalseAnswer, numberValue } from "./answers/shapes.ts";
import { acceptedItems, digitOf } from "./answers/special-shapes.ts";

/**
 * Whether an `open` answer has its text.
 * @param answer - any answer
 */
export function openReady(answer: Answer): boolean {
  return isOpenAnswer(answer) && answer.text.trim() !== "";
}

/**
 * Whether a `choice` answer has 2–8 options, each with text, and at least one right.
 * @param answer - any answer
 */
export function choiceReady(answer: Answer): boolean {
  if (!isChoiceAnswer(answer)) return false;
  const count = answer.options.length;
  if (count < MIN_OPTIONS || count > MAX_OPTIONS) return false;
  return answer.correct.length > 0 && answer.options.every((option) => option.text.trim() !== "");
}

/**
 * Whether a `list` answer has one accepted answer (how many a question needs is its round's rule).
 * @param answer - any answer
 */
export function listReady(answer: Answer): boolean {
  return acceptedItems(answer).length > 0;
}

/**
 * Whether a `digit` answer has its digit.
 * @param answer - any answer
 */
export function digitReady(answer: Answer): boolean {
  return digitOf(answer) !== null;
}

/**
 * Whether a `number` answer has its number.
 * @param answer - any answer
 */
export function numberReady(answer: Answer): boolean {
  return numberValue(answer) !== null;
}

/** The check of each built-in answer type, by id: the same functions the registries' answer types use. */
const ANSWER_READY: Readonly<Record<string, (answer: Answer) => boolean>> = {
  open: openReady,
  choice: choiceReady,
  trueFalse: isTrueFalseAnswer,
  list: listReady,
  digit: digitReady,
  number: numberReady,
  none: () => true,
};

/** The file each built-in question kind needs; `null` = its text alone. */
const KIND_MEDIA: Readonly<Record<string, MediaType | null>> = { text: null, picture: "image", audio: "audio", video: "video" };

/**
 * Whether a question shows what its kind needs: its text, or — for a kind with a file — the file.
 * @param question - any question
 * @param mediaType - the file its kind needs, or `null`
 */
export function contentReady(question: Question, mediaType: MediaType | null): boolean {
  return mediaType === null ? question.prompt.trim() !== "" : question.media !== undefined;
}

/**
 * Whether a question of the built-in kinds and answer types is ready to be played, as `isComplete` with the
 * default registries says it; a kind or an answer type this version does not know counts as ready.
 * @param question - any question
 */
export function isQuestionReady(question: Question): boolean {
  const mediaType = KIND_MEDIA[question.kind];
  const answerReady = ANSWER_READY[question.answer.type];
  if (mediaType === undefined || answerReady === undefined) return true;
  return contentReady(question, mediaType) && answerReady(question.answer);
}

/** What a question still lacks to be played: its text or its file, then what its answer needs. */
export type MissingPart = "text" | "file" | "answer" | "options" | "correct" | "accepted" | "digit" | "number";

/** What a `choice` answer lacks: options (fewer than 2, more than 8, or one without text), then a right one. */
function choiceMissing(answer: Answer): MissingPart[] {
  if (!isChoiceAnswer(answer)) return [];
  const count = answer.options.length;
  const hasOptions = count >= MIN_OPTIONS && count <= MAX_OPTIONS && answer.options.every((option) => option.text.trim() !== "");
  return [...(hasOptions ? [] : ["options" as const]), ...(answer.correct.length > 0 ? [] : ["correct" as const])];
}

/** What each built-in answer type lacks, by id: the same checks as {@link ANSWER_READY}, named. */
const ANSWER_MISSING: Readonly<Record<string, (answer: Answer) => MissingPart[]>> = {
  open: (answer) => (openReady(answer) ? [] : ["answer"]),
  choice: choiceMissing,
  trueFalse: (answer) => (isTrueFalseAnswer(answer) ? [] : ["answer"]),
  list: (answer) => (listReady(answer) ? [] : ["accepted"]),
  digit: (answer) => (digitReady(answer) ? [] : ["digit"]),
  number: (answer) => (numberReady(answer) ? [] : ["number"]),
  none: () => [],
};

/**
 * Says why a question is not finished, in the order a person fixes it: its text or file first, then its answer
 * (audit 2026-12-11, A-10: "Not finished" never said why). Empty exactly when {@link isQuestionReady} is true.
 * @param question - any question
 */
export function missingParts(question: Question): readonly MissingPart[] {
  const mediaType = KIND_MEDIA[question.kind];
  const answerMissing = ANSWER_MISSING[question.answer.type];
  if (mediaType === undefined || answerMissing === undefined) return [];
  const content: MissingPart[] = contentReady(question, mediaType) ? [] : [mediaType === null ? "text" : "file"];
  return [...content, ...answerMissing(question.answer)];
}
