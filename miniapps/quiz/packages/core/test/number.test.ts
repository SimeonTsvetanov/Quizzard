// Answer type `number` (TIEBREAK-PLAN §1.1): the right number and its unit. Its shape sets no range, so
// a saved quiz always opens; the setters clamp and round the way every reader of a guess does.
import { describe, expect, it } from "vitest";
import * as core from "../src/index.ts";
import sample from "./fixtures/v1/sample.quiz.json" with { type: "json" };
import { NOW, questionAt, testEnv } from "./helpers.ts";

const labels: core.RevealLabels = { trueText: "True", falseText: "False" };

/** The version-1 sample with its first question's answer replaced. */
function sampleWithAnswer(answer: Record<string, unknown>): unknown {
  const copy = JSON.parse(JSON.stringify(sample)) as { quiz: { rounds: { questions: { answer: unknown }[] }[] } };
  const question = copy.quiz.rounds[0]?.questions[0];
  if (!question) throw new Error("fixture");
  question.answer = answer;
  return copy;
}

describe("the number answer type", () => {
  it("is registered right after digit and offered in every free round", () => {
    const registries = core.createRegistries();
    expect(registries.answers.list().map((entry) => entry.id)).toEqual(["open", "choice", "trueFalse", "list", "digit", "number", "none"]);
    expect(core.freeAnswerTypes(registries)).toEqual(["open", "choice", "trueFalse", "number"]);
    expect(core.isRoundAnswerType("number", registries)).toBe(false);
  });

  it("a new one is empty and not finished until the number is typed", () => {
    const empty = core.numberAnswer.defaults(core.sequentialIds());
    expect(empty).toEqual({ type: "number" });
    expect(core.numberAnswer.isComplete(empty)).toBe(false);
    expect(core.numberAnswer.isComplete({ type: "number", value: 0 })).toBe(true);
    expect(core.numberAnswer.isComplete({ type: "number", value: 1989, unit: "" })).toBe(true);
  });

  it("a question switched to it gets the empty answer and counts as unfinished", () => {
    const env = testEnv();
    let quiz = core.addRound(core.createQuiz({ name: "Q", language: "en", now: NOW }, env), "Round 1", env);
    quiz = core.addQuestion(quiz, quiz.rounds[0]?.id ?? "", { answerType: "number" }, env);
    const question = questionAt(quiz, 0, 0);
    expect(question.answer).toEqual({ type: "number" });
    expect(core.isComplete({ ...question, prompt: "How tall is Everest?" }, env.registries)).toBe(false);
  });

  it("reveals the number with its unit, in the given format", () => {
    const everest: core.Answer = { type: "number", value: 8848.86, unit: " m " };
    expect(core.numberAnswer.revealText(everest, labels)).toBe("8848.86 m");
    expect(core.numberReveal(everest, { ...labels, formatNumber: (value) => new Intl.NumberFormat("bg").format(value) })).toBe("8848,86 m");
    expect(core.numberReveal({ type: "number", value: 1989 }, { ...labels, formatNumber: (value) => new Intl.NumberFormat("en").format(value) })).toBe("1,989");
    expect(core.numberReveal({ type: "number", unit: "m" }, labels)).toBe("");
    expect(core.numberReveal({ type: "open", text: "1989" }, labels)).toBe("");
    expect(core.numberValue({ type: "number", value: -3 })).toBe(-3);
    expect(core.numberValue({ type: "number", value: "3" })).toBeNull();
  });

  it("has no range in its schema: a saved quiz with a huge number still opens (limits.ts)", () => {
    const result = core.open(sampleWithAnswer({ type: "number", value: 1e15, unit: "x".repeat(100) }));
    expect(result.ok).toBe(true);
    expect(core.open(sampleWithAnswer({ type: "number" })).ok).toBe(true);
    expect(core.open(sampleWithAnswer({ type: "number", value: "1989" })).ok).toBe(false);
  });
});

describe("setting the number and the unit", () => {
  const empty: core.NumberAnswer = { type: "number" };

  it("clamps to ±NUMBER_MAX_ABS and rounds to three decimals with Math.round (1.005 stays 1.005)", () => {
    expect(core.setNumberValue(empty, 1.005)).toEqual({ type: "number", value: 1.005 });
    expect(core.setNumberValue(empty, 8848.8649)).toEqual({ type: "number", value: 8848.865 });
    expect(core.setNumberValue(empty, 1e15).value).toBe(core.NUMBER_MAX_ABS);
    expect(core.setNumberValue(empty, -1e15).value).toBe(-core.NUMBER_MAX_ABS);
    expect(Object.is(core.setNumberValue(empty, -0.0001).value, 0)).toBe(true);
    expect(core.normalizeNumber(Number.NaN)).toBe(0);
    expect(core.normalizeNumber(Number.POSITIVE_INFINITY)).toBe(0);
    expect(core.normalizeNumber(2.0004)).toBe(2);
  });

  it("null clears the number; the unit is cut to 20 characters and an empty one is left out", () => {
    const set = core.setNumberUnit(core.setNumberValue(empty, 1989), "years");
    expect(set).toEqual({ type: "number", value: 1989, unit: "years" });
    expect(core.setNumberValue(set, null)).toEqual({ type: "number", unit: "years" });
    expect(core.setNumberUnit(set, "  ")).toEqual({ type: "number", value: 1989 });
    expect(core.setNumberUnit(set, "y".repeat(30)).unit).toHaveLength(core.NUMBER_UNIT_MAX);
  });

  it("keeps a field a newer version added", () => {
    const newer: core.NumberAnswer = { type: "number", value: 1, tolerance: 5 };
    expect(core.setNumberValue(newer, 2)).toEqual({ type: "number", value: 2, tolerance: 5 });
    expect(core.setNumberUnit(newer, "m")).toEqual({ type: "number", value: 1, tolerance: 5, unit: "m" });
  });
});
