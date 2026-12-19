// After the reveal (ARCHITECTURE §6 steps 7, 9; limits.ts HOST_FRAME_MAX_BYTES): the right answer in the core's own
// words, cut to the protocol's limits, and the results of up to thirteen seats split into host frames that each fit.
import { type Given, MAX_TEAMS, type Question, type RevealLabels } from "@simeonts/quizzard-quiz-core/play";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createRegistries } from "../../core/src/registries.ts";
import { HOST_FRAME_MAX_BYTES, LIST_ITEMS_MAX, type PhoneQuestion, RIGHT_MAX_BYTES, RIGHT_TEXT_MAX, type Result, type Seat, fitsBytes, fitsCharacters, isGivenFor, readHostUp, resultFrames, rightText, utf8Length, wrapFrame } from "../src/index.ts";
import { anyGiven, anyId, textOf } from "./arbitraries.ts";

const LABELS: RevealLabels = { trueText: "True", falseText: "False", formatNumber: (value) => value.toLocaleString("en") };
const question = (answer: Question["answer"]): Question => ({ id: "q1", kind: "text", prompt: "?", answer });
const jsonBytes = (text: string): number => utf8Length(JSON.stringify(text));

describe("rightText", () => {
  const answers: readonly Question["answer"][] = [
    { type: "choice", options: [{ id: "a", text: "Sofia" }, { id: "b", text: "Varna" }, { id: "c", text: "Ruse" }], correct: ["a", "c"] },
    { type: "trueFalse", correct: false },
    { type: "open", text: "The Danube" },
    { type: "number", value: 8848.86, unit: "m" },
    { type: "digit", digit: 7 },
    { type: "list", items: ["Germany", " Austria ", ""] },
    { type: "none" },
  ];

  it("is the reveal text of the answer-type registry, for every built-in type", () => {
    const registry = createRegistries().answers;
    for (const answer of answers) {
      const entry = registry.get(answer.type);
      expect(entry).toBeDefined();
      expect(rightText(question(answer), LABELS)).toBe(entry?.revealText(answer, LABELS));
    }
    expect(registry.list().map((entry) => entry.id).sort()).toEqual(answers.map((answer) => answer.type).sort());
  });

  it("reads as the host shows it", () => {
    expect(rightText(question(answers[0] ?? { type: "none" }), LABELS)).toBe("Sofia, Ruse");
    expect(rightText(question({ type: "number", value: 8848.86, unit: "m" }), LABELS)).toBe("8,848.86 m");
    expect(rightText(question({ type: "song" }), LABELS)).toBe("");
  });

  it("is cut to RIGHT_TEXT_MAX characters, and to RIGHT_MAX_BYTES where characters are heavy", () => {
    const many = rightText(question({ type: "list", items: Array.from({ length: LIST_ITEMS_MAX }, () => "😀".repeat(300)) }), LABELS);
    expect(many === `${"😀".repeat(300)}, ${"😀".repeat(300)}, ${"😀".repeat(300)}, ${"😀".repeat(RIGHT_TEXT_MAX - 3 * 302)}`).toBe(true);
    const escaped = rightText(question({ type: "open", text: "\u0001".repeat(RIGHT_TEXT_MAX) }), LABELS);
    expect(escaped).toBe("\u0001".repeat(Math.floor((RIGHT_MAX_BYTES - 2) / 6)));
    const zalgo = `a${"́".repeat(40)}`;
    const heavy = rightText(question({ type: "open", text: zalgo.repeat(200) }), LABELS);
    expect(jsonBytes(heavy)).toBeLessThanOrEqual(RIGHT_MAX_BYTES);
    // Whole characters only: a letter with its forty accents is kept or dropped as one.
    expect(heavy).toBe(zalgo.repeat(Math.floor((RIGHT_MAX_BYTES - 2) / (jsonBytes(zalgo) - 2))));
  });

  it("any right answer fits RIGHT_TEXT_MAX characters and RIGHT_MAX_BYTES, and starts the full reveal text", () => {
    fc.assert(
      fc.property(textOf(1_500), (text) => {
        const right = rightText(question({ type: "open", text }), LABELS);
        expect(fitsCharacters(right, RIGHT_TEXT_MAX)).toBe(true);
        expect(jsonBytes(right)).toBeLessThanOrEqual(RIGHT_MAX_BYTES);
        expect(text.startsWith(right)).toBe(true);
      }),
    );
  });
});

/** A question that accepts this answer, so `own` is what the room could have frozen. */
function questionFor(own: Given): PhoneQuestion {
  const base = { id: "123e4567-e89b-12d3-a456-426614174000", no: 1, of: 1, text: "?", type: own.type };
  return own.type === "choice" ? { ...base, options: own.picked.map((id) => ({ id, text: id })) } : { ...base, asks: LIST_ITEMS_MAX };
}

const frozenOwn = fc.option(anyGiven.filter((own) => isGivenFor(questionFor(own), own)), { nil: null });
const anyResult: fc.Arbitrary<Result> = fc.record({
  q: anyId,
  right: textOf(RIGHT_TEXT_MAX).map((text) => rightText(question({ type: "open", text }), LABELS)),
  own: frozenOwn,
  mark: fc.constantFrom("right", "wrong", "wait"),
  points: fc.option(fc.double({ noNaN: true, noDefaultInfinity: true }), { nil: null }),
});
const anyResults = fc.dictionary(fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }).map(String), anyResult, { maxKeys: MAX_TEAMS });

describe("resultFrames", () => {
  const small: Result = { q: "q1", right: "Sofia", own: { type: "open", text: "sofia" }, mark: "wait", points: null };

  it("puts every seat in one frame when they fit, with the first running number", () => {
    expect(resultFrames({ 1: small, 2: small }, 7)).toEqual([{ t: "result", n: 7, to: { 1: small, 2: small } }]);
    expect(resultFrames({}, 7)).toEqual([]);
  });

  it("splits thirteen large results into frames that each fit, numbered one after another, seats in order", () => {
    const large: Result = { ...small, right: "€".repeat(RIGHT_TEXT_MAX), own: { type: "list", items: Array.from({ length: 4 }, () => "€".repeat(300)) } };
    const to = Object.fromEntries(Array.from({ length: MAX_TEAMS }, (_, index) => [index + 1, large]));
    const frames = resultFrames(to, 3);
    expect(frames.length).toBeGreaterThan(1);
    expect(frames.map((frame) => frame.n)).toEqual(frames.map((_, index) => 3 + index));
    expect(frames.flatMap((frame) => Object.keys(frame.to).map(Number))).toEqual(Array.from({ length: MAX_TEAMS }, (_, index) => index + 1));
    for (const frame of frames) expect(fitsBytes(wrapFrame(frame), HOST_FRAME_MAX_BYTES)).toBe(true);
  });

  it("throws when one seat's result alone cannot fit a frame", () => {
    const huge: Result = { ...small, right: "x".repeat(HOST_FRAME_MAX_BYTES) };
    expect(() => resultFrames({ 1: huge }, 0)).toThrow(RangeError);
    expect(() => resultFrames({ 1: small, 2: huge }, 0)).toThrow(RangeError);
  });

  it("any results of up to thirteen seats: every frame fits and reads back, every seat once, numbers from n0", () => {
    // Property: a right answer from rightText and an own answer isGivenFor accepted always fit, whatever the characters.
    fc.assert(
      fc.property(anyResults, fc.nat({ max: 1_000_000 }), (to: Record<Seat, Result>, n0) => {
        const frames = resultFrames(to, n0);
        const json = JSON.parse(JSON.stringify(to)) as unknown;
        expect(Object.assign({}, ...frames.map((frame) => JSON.parse(JSON.stringify(frame.to)) as unknown))).toEqual(json);
        frames.forEach((frame, index) => {
          expect(frame.n).toBe(n0 + index);
          const text = wrapFrame(frame);
          expect(fitsBytes(text, HOST_FRAME_MAX_BYTES)).toBe(true);
          expect(readHostUp(JSON.parse(text))).not.toBeNull();
        });
      }),
      { numRuns: 200 },
    );
  });
});
