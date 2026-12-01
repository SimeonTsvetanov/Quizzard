// @vitest-environment jsdom
// Answer type `number` on the slide (TIEBREAK-PLAN §1.1): a line to write on, then the number in the
// game language's format with its unit; the host's answer line says the same.
import { describe, expect, it } from "vitest";
import { stageLabels } from "../src/env.ts";
import { createTranslator } from "../src/i18n/translate.ts";
import { answerSlides } from "../src/render/answers/index.ts";
import { numberAnswerSlide } from "../src/render/answers/number.ts";
import type { SlideView } from "../src/render/registry.ts";

function view(lang: "en" | "bg", reveal: boolean): SlideView {
  return { reveal, labels: stageLabels(createTranslator(lang), lang) };
}

function slide(answer: { type: string; [field: string]: unknown }, slideView: SlideView): HTMLElement {
  const part = numberAnswerSlide.parts?.slide(answer, slideView);
  if (!part) throw new Error("no part");
  return part;
}

describe("the number answer on the slide", () => {
  it("is registered with the slide's answer types", () => {
    expect(answerSlides.map((entry) => entry.id)).toContain("number");
  });

  it("shows a line to write on before the reveal, and nothing of the answer", () => {
    const part = slide({ type: "number", value: 8849, unit: "m" }, view("en", false));
    expect(part.querySelector(".quiz-slide-line")).not.toBeNull();
    expect(part.textContent).toBe("");
  });

  it("reveals the number in the game language's format with its unit", () => {
    expect(slide({ type: "number", value: 8848.86, unit: "m" }, view("en", true)).querySelector(".quiz-slide-right")?.textContent).toBe("8,848.86 m");
    expect(slide({ type: "number", value: 8848.86, unit: "m" }, view("bg", true)).querySelector(".quiz-slide-right")?.textContent).toBe("8848,86 m");
    expect(numberAnswerSlide.text({ type: "number", value: 1989 }, view("en", true).labels)).toBe("1,989");
  });

  it("an answer without its number reveals the 'no answer' word", () => {
    const labels = view("en", true).labels;
    expect(slide({ type: "number" }, view("en", true)).querySelector(".quiz-slide-right")?.textContent).toBe(labels.emptyAnswer);
  });
});
