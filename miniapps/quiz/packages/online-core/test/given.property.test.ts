// Properties of the answer check (ARCHITECTURE §4 "Limits", limits.ts PHONE_FRAME_MAX_BYTES): whatever isGivenFor
// accepts fits one phone frame and reads back through it; whatever a pad can write for a real question is accepted;
// and nothing makes it throw.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ANSWER_TEXT_MAX, ASKS_MAX, PHONE_FRAME_MAX_BYTES, type PhoneQuestion, SPOKEN_VERSIONS, fitsBytes, isGivenFor, readFrame, wrapFrame } from "../src/index.ts";
import { anyGiven, anyQuestion, textOf } from "./arbitraries.ts";

/** Characters of 1 to 4 bytes, and the ones JSON escapes (a quote, a backslash): the heaviest a pad can type. */
const padUnit = fc.constantFrom("a", "ж", "€", "😀", '"', "\\", " ");
/** A pad's field: at most ANSWER_TEXT_MAX UTF-16 units, as an input's `maxlength` counts them. */
const padText = fc.array(padUnit, { maxLength: ANSWER_TEXT_MAX }).map((units) => {
  let text = "";
  for (const unit of units) if (text.length + unit.length <= ANSWER_TEXT_MAX) text += unit;
  return text;
});

/** An answer of the question's own type, of any size: options among those shown, up to `asks` items. */
function answerFor(question: PhoneQuestion, text: fc.Arbitrary<string>): fc.Arbitrary<unknown> {
  switch (question.type) {
    case "choice":
      return fc.subarray((question.options ?? []).map((option) => option.id)).map((picked) => ({ type: "choice", picked }));
    case "trueFalse":
      return fc.boolean().map((value) => ({ type: "trueFalse", value }));
    case "open":
    case "number":
      return text.map((typed) => ({ type: question.type, text: typed }));
    case "digit":
      return fc.integer({ min: 0, max: 9 }).map((digit) => ({ type: "digit", digit }));
    case "list":
      return fc.array(text, { maxLength: question.asks ?? 0 }).map((items) => ({ type: "list", items }));
  }
}

const anyAnswerTo = anyQuestion.chain((question) => fc.tuple(fc.constant(question), fc.oneof(answerFor(question, textOf(ANSWER_TEXT_MAX)), anyGiven, fc.anything())));

describe("isGivenFor properties", () => {
  it("an accepted answer, in any characters, fits one phone frame and reads back through it", () => {
    // Property: the size rule holds for every running number and every spoken version.
    fc.assert(
      fc.property(anyAnswerTo, fc.maxSafeNat(), fc.constantFrom(...SPOKEN_VERSIONS), ([question, given], n, v) => {
        if (!isGivenFor(question, given)) return;
        const frame = wrapFrame({ t: "answer", q: question.id, n, given }, v);
        expect(fitsBytes(frame, PHONE_FRAME_MAX_BYTES)).toBe(true);
        expect(readFrame(frame, "phoneUp", PHONE_FRAME_MAX_BYTES)?.message).toEqual(JSON.parse(JSON.stringify({ t: "answer", q: question.id, n, given })));
      }),
      { numRuns: 500 },
    );
  });

  it("every answer a pad can write for a real question (a UUID id, at most ASKS_MAX answers) is accepted", () => {
    // Property: the size rule refuses nothing the pads produce.
    const realQuestion = fc.tuple(anyQuestion, fc.uuid()).map(([question, id]): PhoneQuestion => ({ ...question, id, ...(question.type === "list" ? { asks: Math.min(question.asks ?? 1, ASKS_MAX) } : {}) }));
    fc.assert(
      fc.property(realQuestion.chain((question) => fc.tuple(fc.constant(question), answerFor(question, padText))), ([question, given]) => {
        if (question.type === "choice" && question.options === undefined) return;
        expect(isGivenFor(question, given)).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it("never throws, whatever the question and the value", () => {
    fc.assert(
      fc.property(anyQuestion, fc.oneof(fc.anything(), anyGiven), (question, value) => {
        expect(typeof isGivenFor(question, value)).toBe("boolean");
      }),
    );
  });
});
