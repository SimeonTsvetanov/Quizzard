// The hand-written number shape (answers/shapes.ts, Zod-free for the exported player) must agree with
// the `number` answer type's Zod schema on any value, as play.test.ts holds the other shapes.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Answer, isNumberAnswer, numberAnswer } from "../src/index.ts";

const anyValue = fc.oneof(fc.double(), fc.integer(), fc.constant(1e15), fc.constant(Number.NaN), fc.constant(Number.POSITIVE_INFINITY), fc.string(), fc.boolean(), fc.constant(null), fc.constant(undefined));
const anyNumberAnswer = fc.record({ type: fc.constantFrom("number", "open", "other"), value: anyValue, unit: anyValue }, { requiredKeys: ["type"] });

describe("the number shape (answers/shapes.ts)", () => {
  it("property: isNumberAnswer agrees with the Zod schema on any value", () => {
    fc.assert(fc.property(anyNumberAnswer, (value) => {
      const answer: Answer = value;
      expect(isNumberAnswer(answer)).toBe(numberAnswer.schema.safeParse(answer).success);
    }), { numRuns: 1000 });
  });

  it("takes no limits: a huge number and a long unit are the shape", () => {
    const huge: Answer = { type: "number", value: 1e15, unit: "x".repeat(100) };
    expect(isNumberAnswer(huge)).toBe(true);
    expect(numberAnswer.schema.safeParse(huge).success).toBe(true);
  });
});
