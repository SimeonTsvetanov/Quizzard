// fast-check arbitraries of the host's quiz questions for the "no right answer reaches a phone" properties: every text a
// phone may see is written in a–z and spaces, every secret (accepted texts, a list's items, notes, the explanation,
// media ids, the points' note, a kind's data) in Greek letters, and a number's value has at least six digits — so a
// secret in a phone's question can be found by its letters alone, never by chance.
import { type Answer, type Question, isChoiceAnswer } from "@simeonts/quizzard-quiz-core/play";
import fc from "fast-check";

/** A text a phone may see. */
export const visibleText = fc.stringMatching(/^[a-z ]{0,40}$/);
/** A secret: never in a phone's question. */
export const secretText = fc.stringMatching(/^[α-ω]{3,20}$/);
/** Any letter of a secret. */
export const SECRET_LETTER = /[α-ω]/;

const questionId = fc.stringMatching(/^q-[a-z]{1,10}$/);
const options = fc.uniqueArray(fc.stringMatching(/^o-[a-z]{1,8}$/), { minLength: 2, maxLength: 8 }).chain((ids) =>
  fc.tuple(fc.constant(ids), fc.array(visibleText, { minLength: ids.length, maxLength: ids.length }), fc.subarray(ids)),
);

/** An answer of every type the core knows, with its secret part. */
export const anyAnswer: fc.Arbitrary<Answer> = fc.oneof(
  options.map(([ids, texts, correct]) => ({ type: "choice", options: ids.map((id, index) => ({ id, text: texts[index] ?? "" })), correct })),
  fc.boolean().map((correct) => ({ type: "trueFalse", correct })),
  secretText.map((text) => ({ type: "open", text })),
  fc.record({ value: fc.oneof(fc.integer({ min: 100_000, max: 1e12 }), fc.double({ min: 100_000, max: 1e9, noNaN: true })), unit: visibleText }, { requiredKeys: ["value"] }).map((answer) => ({ type: "number", ...answer })),
  fc.integer({ min: 0, max: 9 }).map((digit) => ({ type: "digit", digit })),
  fc.array(secretText, { minLength: 1, maxLength: 60 }).map((items) => ({ type: "list", items })),
  fc.constant({ type: "none" }),
);

/** A question with every field a quiz can give it; the optional ones may be left out. */
export const anyQuizQuestion: fc.Arbitrary<Question> = fc.record(
  {
    id: questionId,
    kind: fc.constantFrom("text", "picture", "audio", "video"),
    prompt: visibleText,
    answer: anyAnswer,
    media: secretText.map((id) => ({ id })),
    answerMedia: secretText.map((id) => ({ id })),
    music: secretText.map((id) => ({ id })),
    explanation: secretText,
    note: secretText,
    seconds: fc.integer({ min: 5, max: 600 }),
    points: fc.record({ value: fc.integer({ min: 0, max: 10 }), note: secretText }),
    data: secretText.map((secret) => ({ secret })),
  },
  { requiredKeys: ["id", "kind", "prompt", "answer"] },
);

/** The secret part of an answer, drawn again: a choice's right options, the text, the number, the digit, the items. */
function otherAnswer(answer: Answer): fc.Arbitrary<Answer> {
  switch (answer.type) {
    case "choice": {
      const ids = isChoiceAnswer(answer) ? answer.options.map((option) => option.id) : [];
      return fc.subarray(ids).map((correct) => ({ ...answer, correct }));
    }
    case "trueFalse":
      return fc.boolean().map((correct) => ({ ...answer, correct }));
    case "open":
      return secretText.map((text) => ({ ...answer, text }));
    case "number":
      return fc.integer({ min: 100_000, max: 1e12 }).map((value) => ({ ...answer, value }));
    case "digit":
      return fc.integer({ min: 0, max: 9 }).map((digit) => ({ ...answer, digit }));
    case "list":
      return fc.array(secretText, { minLength: 1, maxLength: 60 }).map((items) => ({ ...answer, items }));
    default:
      return fc.constant(answer);
  }
}

/**
 * Whether a question's answer has several right options: the one bit of a right answer a phone gets
 * (`PhoneQuestion.several`, decision 2026-12-15 — playing alone shows it too).
 * @param question - a quiz question
 */
export function hasSeveral(question: Question): boolean {
  return isChoiceAnswer(question.answer) && question.answer.correct.length > 1;
}

/**
 * The same question with every secret drawn again — the right answer (also how many options are right), the notes, the
 * media, the points, the data — and only what a phone may see kept: its id, prompt and the visible part of its answer.
 * @param question - a question of {@link anyQuizQuestion}
 */
export function withAnySecrets(question: Question): fc.Arbitrary<Question> {
  return fc.tuple(otherAnswer(question.answer), anyQuizQuestion).map(([answer, other]) => ({ ...other, id: question.id, prompt: question.prompt, answer }));
}

/**
 * The same question with every secret drawn again but {@link hasSeveral}, the one bit a phone is given: a choice keeps
 * one right option or several, whichever it had.
 * @param question - a question of {@link anyQuizQuestion}
 */
export function withOtherSecrets(question: Question): fc.Arbitrary<Question> {
  return withAnySecrets(question).filter((other) => hasSeveral(other) === hasSeveral(question));
}
