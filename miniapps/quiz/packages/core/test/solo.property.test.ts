// Properties of playing alone (SOLO-SPEC S3–S5) over any answers: choice is right exactly on set equality,
// an empty typed answer is always fixed wrong, a typed answer with text is never fixed, and a round's points
// stay between 0 and what its questions and its bonus can give.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Given, type Question, type Round, finalMark, judge, roundMaxPoints, soloRoundPoints, unmarked } from "../src/play.ts";

const OPTION_IDS = ["a", "b", "c", "d", "e"];
const RULES = { lang: "en" };
const ids = fc.subarray(OPTION_IDS);
const blank = fc.array(fc.constantFrom(" ", "\t", "\n", " ", " "), { maxLength: 6 }).map((parts) => parts.join(""));
const choice = (correct: readonly string[]): Question => ({ id: "q", kind: "text", prompt: "?", answer: { type: "choice", options: OPTION_IDS.map((id) => ({ id, text: id })), correct } });

/** A given of any type with any value, or nothing. */
const anyGiven: fc.Arbitrary<Given | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.array(fc.constantFrom(...OPTION_IDS, "z"), { maxLength: 6 }).map((picked): Given => ({ type: "choice", picked })),
  fc.boolean().map((value): Given => ({ type: "trueFalse", value })),
  fc.string({ maxLength: 12 }).map((text): Given => ({ type: "open", text })),
  fc.oneof(fc.string({ maxLength: 8 }), fc.integer().map(String)).map((text): Given => ({ type: "number", text })),
  fc.integer({ min: -1, max: 10 }).map((digit): Given => ({ type: "digit", digit })),
);

/** A question of any answerable type, with its own points or the round's. */
const anyQuestion = (id: string): fc.Arbitrary<Question> =>
  fc.record({
    answer: fc.oneof(
      ids.map((correct) => ({ type: "choice", options: OPTION_IDS.map((option) => ({ id: option, text: option })), correct })),
      fc.boolean().map((correct) => ({ type: "trueFalse", correct })),
      fc.string({ maxLength: 12 }).map((text) => ({ type: "open", text })),
      fc.integer({ min: -50, max: 50 }).map((value) => ({ type: "number", value })),
      fc.integer({ min: 0, max: 9 }).map((digit) => ({ type: "digit", digit })),
    ),
    points: fc.option(fc.integer({ min: 0, max: 100 }), { nil: undefined }),
  }).map(({ answer, points }) => ({ id, kind: "text", prompt: "?", answer, ...(points === undefined ? {} : { points: { value: points } }) }));

/** A standard or Safe round of 0–6 questions with what was given and marked for each. */
const anyGame = fc
  .record({ kind: fc.constantFrom("standard", "safe"), count: fc.integer({ min: 0, max: 6 }), points: fc.integer({ min: 0, max: 10 }), bonus: fc.integer({ min: 0, max: 20 }) })
  .chain(({ kind, count, points, bonus }) => {
    const questionIds = Array.from({ length: count }, (_, index) => `q${String(index)}`);
    return fc.record({
      round: fc.tuple(...questionIds.map(anyQuestion)).map((questions): Round => ({ id: "r", kind, name: "R", defaults: { seconds: 30, points: { value: points }, questionKind: "text", answerType: "open" }, questions, data: { bonus } })),
      answers: fc.tuple(...questionIds.map(() => anyGiven)).map((given) => Object.fromEntries(questionIds.flatMap((id, index) => (given[index] ? [[id, given[index]]] : [])))),
      marks: fc.tuple(...questionIds.map(() => fc.option(fc.boolean(), { nil: undefined }))).map((own) => Object.fromEntries(questionIds.flatMap((id, index) => (own[index] === undefined ? [] : [[id, own[index]]])))),
    });
  });

describe("solo properties", () => {
  it("choice: right ⇔ the picked set equals the right set and is not empty", () => {
    fc.assert(fc.property(ids, fc.array(fc.constantFrom(...OPTION_IDS, "z"), { maxLength: 8 }), (correct, picked) => {
      const isEqual = picked.length > 0 && new Set(picked).size === correct.length && correct.every((id) => picked.includes(id));
      expect(judge(choice(correct), { type: "choice", picked }, RULES)).toEqual({ fixed: true, mark: isEqual ? "right" : "wrong" });
    }));
  });

  it("a typed answer of only spaces is always fixed wrong, whatever the person marked", () => {
    fc.assert(fc.property(blank, fc.constantFrom("open", "number"), fc.option(fc.boolean(), { nil: undefined }), (text, type, own) => {
      const question: Question = { id: "q", kind: "text", prompt: "?", answer: type === "open" ? { type, text } : { type, value: 0 } };
      expect(judge(question, { type, text }, RULES)).toEqual({ fixed: true, mark: "wrong" });
      expect(finalMark(question, { type, text }, own, RULES)).toBe("wrong");
    }));
  });

  it("a typed answer with text is never fixed and never proposed wrong", () => {
    fc.assert(fc.property(fc.string({ minLength: 1, maxLength: 20 }).filter((text) => text.trim() !== ""), fc.string({ maxLength: 20 }), (text, right) => {
      const open: Question = { id: "q", kind: "text", prompt: "?", answer: { type: "open", text: right } };
      expect(judge(open, { type: "open", text }, RULES)).toMatchObject({ fixed: false });
      expect(finalMark(open, { type: "open", text }, undefined, RULES)).not.toBe("wrong");
    }));
  });

  it("the round's points stay within 0 and its questions' points plus its bonus; nothing is unmarked once every answer has a mark", () => {
    fc.assert(fc.property(anyGame, ({ round, answers, marks }) => {
      const points = soloRoundPoints(round, answers, marks, RULES) ?? Number.NaN;
      expect(points).toBeGreaterThanOrEqual(0);
      expect(points).toBeLessThanOrEqual(roundMaxPoints(round));
      const all = Object.fromEntries(round.questions.map((question) => [question.id, true]));
      expect(unmarked(round, answers, all, RULES)).toEqual([]);
    }), { numRuns: 300 });
  });
});
