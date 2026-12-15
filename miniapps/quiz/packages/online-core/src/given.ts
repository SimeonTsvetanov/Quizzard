// Whether an answer fits the question it answers (docs/online/ARCHITECTURE.md §4 "Limits", §6 step 5): the phone asks
// before it sends, the room before it keeps an answer — one rule for both. The frame readers (guards.ts) have already
// checked the answer's shape and sizes; this adds what only the open question knows.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { BAD } from "./fields.ts";
import { PHONE_FRAME_MAX_BYTES, fitsBytes } from "./limits.ts";
import { given as givenShape } from "./parts.ts";
import { type PhoneQuestion, wrapFrame } from "./protocol.ts";

/** Whether the picked options are options shown, each once. */
function isPickedFrom(question: PhoneQuestion, picked: readonly string[]): boolean {
  const shown = new Set((question.options ?? []).map((option) => option.id));
  return new Set(picked).size === picked.length && picked.every((id) => shown.has(id));
}

/** Whether an answer of the question's type fits what the question shows and asks. */
function fitsQuestion(question: PhoneQuestion, given: Given): boolean {
  switch (given.type) {
    case "choice":
      return isPickedFrom(question, given.picked);
    case "list":
      return given.items.length <= (question.asks ?? 0);
    case "trueFalse":
    case "open":
    case "number":
    case "digit":
      return true;
  }
}

/**
 * Whether the `answer` frame that carries this answer fits a phone frame, with the largest running number: the size
 * rule of `PHONE_FRAME_MAX_BYTES` (limits.ts), so whatever is accepted can be sent and kept in a socket's attachment.
 */
function fitsAnswerFrame(question: PhoneQuestion, given: Given): boolean {
  return fitsBytes(wrapFrame({ t: "answer", q: question.id, n: Number.MAX_SAFE_INTEGER, given }), PHONE_FRAME_MAX_BYTES);
}

/** Why an answer does not fit its question: its shape (type, options, items) or its size (the frame it needs). */
export type AnswerFault = "shape" | "size";

/**
 * Tells why a value is not an answer to this question, by the rules of {@link isGivenFor}: `"shape"` when it is not
 * of the question's answer type or does not fit what the question shows and asks, `"size"` when only the frame that
 * would carry it is too large. The room answers a phone with this reason (`refused`).
 * @param question - the open question, as the phone got it
 * @param given - anything (a phone's answer as read off a frame, or as a pad made it)
 * @returns `null` when the value is an answer to the question
 */
export function answerFault(question: PhoneQuestion, given: unknown): AnswerFault | null {
  const checked = givenShape(given);
  if (checked === BAD || checked.type !== question.type || !fitsQuestion(question, checked)) return "shape";
  return fitsAnswerFrame(question, checked) ? null : "size";
}

/**
 * Tells whether a value is an answer to this question: of the question's answer type; `choice` ids among the options
 * shown, each once (none picked is allowed: the team cleared its pick); a `digit` 0–9; a `list` with at most the answers
 * the question asks for; every text within `ANSWER_TEXT_MAX` characters; and the whole answer small enough that the
 * frame carrying it fits `PHONE_FRAME_MAX_BYTES`. "No answer" is `null`, which is not an answer.
 * @param question - the open question, as the phone got it
 * @param given - anything (a phone's answer as read off a frame, or as a pad made it)
 */
export function isGivenFor(question: PhoneQuestion, given: unknown): given is Given {
  return answerFault(question, given) === null;
}
