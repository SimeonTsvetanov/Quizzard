// Whether an answer fits the open question (ARCHITECTURE §4 "Limits"): what the real pads write is accepted, anything
// else — another type, an option not shown, a digit out of range, more answers than asked, a text too long, a frame too
// large — is refused.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { ANSWER_TEXT_MAX, PHONE_FRAME_MAX_BYTES, type PhoneQuestion, isGivenFor, utf8Length, wrapFrame } from "../src/index.ts";

const UUID = "123e4567-e89b-12d3-a456-426614174000";
const base = { id: UUID, no: 1, of: 10, text: "?" };
const choice: PhoneQuestion = { ...base, type: "choice", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }, { id: "c", text: "C" }] };
const pyramid: PhoneQuestion = { ...base, type: "list", asks: 4 };
const of = (type: PhoneQuestion["type"]): PhoneQuestion => ({ ...base, type });
const answerFrame = (q: string, given: Given): number => utf8Length(wrapFrame({ t: "answer", q, n: Number.MAX_SAFE_INTEGER, given }));

describe("isGivenFor accepts what the pads write", () => {
  it("one or several options shown, or none picked", () => {
    expect(isGivenFor(choice, { type: "choice", picked: ["b"] })).toBe(true);
    expect(isGivenFor(choice, { type: "choice", picked: ["c", "a"] })).toBe(true);
    expect(isGivenFor(choice, { type: "choice", picked: [] })).toBe(true);
  });

  it("true or false, a text, a typed number, a digit 0–9", () => {
    expect(isGivenFor(of("trueFalse"), { type: "trueFalse", value: false })).toBe(true);
    expect(isGivenFor(of("open"), { type: "open", text: "Sofia" })).toBe(true);
    expect(isGivenFor(of("open"), { type: "open", text: "" })).toBe(true);
    expect(isGivenFor(of("number"), { type: "number", text: "8 849,5" })).toBe(true);
    expect(isGivenFor(of("digit"), { type: "digit", digit: 0 })).toBe(true);
    expect(isGivenFor(of("digit"), { type: "digit", digit: 9 })).toBe(true);
  });

  it("a list of up to the answers asked for, empty places included", () => {
    expect(isGivenFor(pyramid, { type: "list", items: ["Germany", "", "Austria"] })).toBe(true);
    expect(isGivenFor(pyramid, { type: "list", items: [] })).toBe(true);
  });

  it("the largest Golden pyramid answer a pad can write: four full fields of 3-byte characters (3,755 bytes)", () => {
    const largest: Given = { type: "list", items: Array.from({ length: 4 }, () => "€".repeat(ANSWER_TEXT_MAX)) };
    expect(answerFrame(UUID, largest)).toBe(3_755);
    expect(isGivenFor(pyramid, largest)).toBe(true);
    expect(isGivenFor(pyramid, { type: "list", items: Array.from({ length: 4 }, () => '"'.repeat(ANSWER_TEXT_MAX)) })).toBe(true);
    expect(isGivenFor(pyramid, { type: "list", items: Array.from({ length: 4 }, () => "😀".repeat(ANSWER_TEXT_MAX / 2)) })).toBe(true);
  });
});

describe("isGivenFor refuses the rest", () => {
  it("an answer of another type, no answer, or no answer shape at all", () => {
    expect(isGivenFor(of("open"), { type: "number", text: "1" })).toBe(false);
    expect(isGivenFor(of("open"), null)).toBe(false);
    expect(isGivenFor(of("open"), undefined)).toBe(false);
    expect(isGivenFor(of("open"), "Sofia")).toBe(false);
    expect(isGivenFor(of("open"), { type: "open" })).toBe(false);
    expect(isGivenFor(of("trueFalse"), { type: "trueFalse", value: "true" })).toBe(false);
  });

  it("an option not shown, one picked twice, or options of a question without any", () => {
    expect(isGivenFor(choice, { type: "choice", picked: ["d"] })).toBe(false);
    expect(isGivenFor(choice, { type: "choice", picked: ["a", "a"] })).toBe(false);
    expect(isGivenFor(of("choice"), { type: "choice", picked: ["a"] })).toBe(false);
  });

  it("a digit out of 0–9 or not whole", () => {
    for (const digit of [-1, 10, 1.5, Number.NaN]) expect(isGivenFor(of("digit"), { type: "digit", digit })).toBe(false);
  });

  it("more answers than asked, or a list for a question that asks for none", () => {
    expect(isGivenFor(pyramid, { type: "list", items: ["a", "b", "c", "d", "e"] })).toBe(false);
    expect(isGivenFor(of("list"), { type: "list", items: ["a"] })).toBe(false);
  });

  it("a text longer than an answer may be", () => {
    expect(isGivenFor(of("open"), { type: "open", text: "x".repeat(ANSWER_TEXT_MAX + 1) })).toBe(false);
    expect(isGivenFor(pyramid, { type: "list", items: ["x".repeat(ANSWER_TEXT_MAX + 1)] })).toBe(false);
  });

  it("an answer whose frame would not fit, though every text is within its characters", () => {
    const heavy: Given = { type: "list", items: Array.from({ length: 4 }, () => "😀".repeat(ANSWER_TEXT_MAX)) };
    expect(answerFrame(UUID, heavy)).toBeGreaterThan(PHONE_FRAME_MAX_BYTES);
    expect(isGivenFor(pyramid, heavy)).toBe(false);
    const family = "👨‍👩‍👧‍👦";
    expect(isGivenFor(of("open"), { type: "open", text: family.repeat(ANSWER_TEXT_MAX) })).toBe(false);
  });
});
