// A question as a phone sees it (docs/online/ARCHITECTURE.md §4, SPEC O3, O4): what to answer and how, built from the
// host's quiz. Every field is copied by name from what a phone needs, so a right answer, a note or a media reference can
// never ride along. Used by the host's device when it shows a question; the room and the phones only read the result.
import { type Question, isChoiceAnswer, isNumberAnswer } from "@simeonts/quizzard-quiz-core/play";
import { ID_MAX, LIST_ITEMS_MAX, OPTIONS_MAX, OPTION_TEXT_MAX, QUESTION_NUMBER_MAX, QUESTION_TEXT_MAX, UNIT_MAX, cutText, fitsText } from "./limits.ts";
import type { PhoneHead, PhoneQuestion } from "./protocol.ts";

/**
 * A question of the host's quiz with its number in the quiz. The player's `PlacedQuestion` (round, question, place in
 * the round) plus `no` and `of` is one; only the question and its number are read.
 */
export interface NumberedQuestion {
  readonly question: Question;
  /** Its number in the quiz, from 1. */
  readonly no: number;
  /** How many questions the quiz has. */
  readonly of: number;
}

type Options = NonNullable<PhoneQuestion["options"]>;

const isId = (text: string): boolean => text !== "" && fitsText(text, ID_MAX);
const isNumber = (value: number): boolean => Number.isSafeInteger(value) && value >= 1 && value <= QUESTION_NUMBER_MAX;

/** The options to tap, ids and texts only, or `null` when they cannot be sent (too many, an id too long). */
function optionsOf(question: Question): Options | null {
  const { answer } = question;
  if (!isChoiceAnswer(answer) || answer.options.length === 0 || answer.options.length > OPTIONS_MAX) return null;
  if (!answer.options.every((option) => isId(option.id))) return null;
  return answer.options.map((option) => ({ id: option.id, text: cutText(option.text, OPTION_TEXT_MAX) }));
}

/** What a phone needs of a question's answer. */
type AnswerPart = Pick<PhoneQuestion, "type" | "options" | "several" | "asks" | "unit">;

/** The answer's own part of a phone question: its type with the options, the answers asked for or a unit; `null` when it cannot be answered on a phone. */
function answerPartOf(question: Question, asks: number): AnswerPart | null {
  const { answer } = question;
  switch (answer.type) {
    case "choice": {
      const options = optionsOf(question);
      if (options === null) return null;
      // The one bit of the right answer a phone gets (decision 2026-12-15): playing alone shows it too (the player's
      // `tapped` switches options when several are right), and without it a team could never pick a right answer.
      return isChoiceAnswer(answer) && answer.correct.length > 1 ? { type: "choice", options, several: true } : { type: "choice", options };
    }
    case "list":
      return Number.isSafeInteger(asks) && asks >= 1 && asks <= LIST_ITEMS_MAX ? { type: "list", asks } : null;
    case "number": {
      const unit = isNumberAnswer(answer) ? cutText((answer.unit ?? "").trim(), UNIT_MAX) : "";
      return unit === "" ? { type: "number" } : { type: "number", unit };
    }
    case "trueFalse":
    case "open":
    case "digit":
      return { type: answer.type };
    default:
      // Because a type a phone has no pad for (a task, "none", one from a newer file) is answered on paper.
      return null;
  }
}

/**
 * Returns a question as a phone sees it (SPEC O3, O4): its number, text, answer type, the options' ids and texts, whether
 * a choice has several right options (`several`, never which), the answers a list asks for and a number's unit — and
 * nothing else: never which option is right, an accepted text, the number or its tolerance, a list's items, the
 * explanation, the host's note, the points or any media.
 * @param placed - the question and its number in the quiz
 * @param asks - how many answers a list asks for (the core's `answersAsked`); read only for a list
 * @returns `null` for a question a phone cannot answer: an answer type without a pad, a list that asks for none, an
 * id or a number the protocol cannot carry, more options than it carries. Texts are cut to the protocol's limits.
 */
export function phoneQuestion(placed: NumberedQuestion, asks: number): PhoneQuestion | null {
  const { question, no, of } = placed;
  if (!isId(question.id) || !isNumber(no) || !isNumber(of) || no > of) return null;
  const part = answerPartOf(question, asks);
  return part === null ? null : { id: question.id, no, of, text: cutText(question.prompt, QUESTION_TEXT_MAX), ...part };
}

/**
 * Returns a question's head as a phone shows it around the questions (an answer on the big screen, a task): its number
 * and words only — never how it is answered or its answer.
 * @param placed - the question with its number in the quiz and the quiz's count
 * @returns `null` for an id or a number a frame cannot carry
 */
export function phoneHead(placed: NumberedQuestion): PhoneHead | null {
  const { question, no, of } = placed;
  if (!isId(question.id) || !isNumber(no) || !isNumber(of) || no > of) return null;
  return { id: question.id, no, of, text: cutText(question.prompt, QUESTION_TEXT_MAX) };
}
